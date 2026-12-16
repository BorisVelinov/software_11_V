"""Приятели: покани, приемане, премахване и търсене на хора."""

from typing import Any

from app.core.errors import AppError, ForbiddenError, NotFoundError
from app.repositories.base import Database
from app.repositories.collections import FriendshipRepository, UserRepository
from app.schemas.social import (
    FriendList,
    Friendship,
    FriendshipState,
    FriendshipStatus,
    NotificationType,
    Person,
)
from app.schemas.user import User
from app.services.notifications import NotificationService

SEARCH_LIMIT = 20


def friendship_id(user_id: str, other_id: str) -> str:
    return "_".join(sorted((user_id, other_id)))


def _person(user: User, state: FriendshipState) -> Person:
    return Person(
        id=user.id,
        name=user.display_name,
        photo_url=user.photo_url,
        city=user.city,
        friendship=state,
    )


def _state(friendship: Friendship | None, viewer_id: str) -> FriendshipState:
    if friendship is None:
        return FriendshipState.NONE
    if friendship.status == FriendshipStatus.ACCEPTED:
        return FriendshipState.FRIENDS
    if friendship.requester_id == viewer_id:
        return FriendshipState.OUTGOING
    return FriendshipState.INCOMING


class FriendService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.repo = FriendshipRepository(db)
        self.users = UserRepository(db)

    def state(self, viewer_id: str, other_id: str) -> FriendshipState:
        return _state(self.repo.get(friendship_id(viewer_id, other_id)), viewer_id)

    def are_friends(self, user_id: str, other_id: str) -> bool:
        return self.state(user_id, other_id) == FriendshipState.FRIENDS

    def add(self, user_id: str, other_id: str) -> FriendshipState:
        """Праща покана. Ако другият вече е поканил потребителя, приема неговата."""
        if user_id == other_id:
            raise AppError("self_friend", "Не можете да добавите себе си.")
        user = self.users.get(user_id)
        other = self.users.get(other_id)
        if user is None or other is None or other.disabled:
            raise NotFoundError("Потребителят не е намерен.")
        if other_id in user.blocked_user_ids or user_id in other.blocked_user_ids:
            raise ForbiddenError("Не можете да добавите този потребител.")

        key = friendship_id(user_id, other_id)

        def operation(tx: Any) -> tuple[FriendshipState, NotificationType | None]:
            current = self.repo.get(key, tx)
            state = _state(current, user_id)
            if current is None:
                self.repo.save(
                    Friendship(id=key, user_ids=sorted((user_id, other_id)), requester_id=user_id),
                    tx,
                )
                return FriendshipState.OUTGOING, NotificationType.FRIEND_REQUESTED
            if state == FriendshipState.INCOMING:
                self.repo.update(key, {"status": FriendshipStatus.ACCEPTED}, tx)
                return FriendshipState.FRIENDS, NotificationType.FRIEND_ACCEPTED
            return state, None

        state, kind = self.db.run_transaction(operation)
        if kind:
            # Постоянният id пази от купчина известия при повторни покани.
            NotificationService(self.db).notify(
                other_id,
                kind,
                {"actorId": user_id, "actorName": user.display_name},
                doc_id=f"{kind.value}_{user_id}_{other_id}",
            )
        return state

    def remove(self, user_id: str, other_id: str) -> None:
        """Премахва приятел, отказва получена или оттегля изпратена покана."""
        self.repo.delete(friendship_id(user_id, other_id))

    def overview(self, user_id: str) -> FriendList:
        states = {
            next(uid for uid in item.user_ids if uid != user_id): _state(item, user_id)
            for item in self.repo.find([("userIds", "array_contains", user_id)])
        }
        users = self.users.find([("id", "in", list(states))]) if states else []
        people = [
            _person(user, states[user.id])
            for user in sorted(users, key=lambda user: user.display_name.casefold())
            if not user.disabled
        ]

        def having(state: FriendshipState) -> list[Person]:
            return [person for person in people if person.friendship == state]

        return FriendList(
            friends=having(FriendshipState.FRIENDS),
            incoming=having(FriendshipState.INCOMING),
            outgoing=having(FriendshipState.OUTGOING),
        )

    def search(self, user_id: str, text: str) -> list[Person]:
        """Хора по част от името или по целия имейл.

        Без попълнен профил името може да е част от имейла, затова такива хора излизат
        само за някого, който вече знае точния им имейл.
        """
        viewer = self.users.get(user_id)
        blocked = set(viewer.blocked_user_ids) if viewer else set()
        found = self.users.find(
            [
                *(
                    [("email", "==", text.lower())]
                    if "@" in text
                    else [("displayName", "icontains", text), ("onboarded", "==", True)]
                ),
                ("disabled", "==", False),
                ("id", "!=", user_id),
            ],
            order_by="displayName",
            limit=SEARCH_LIMIT,
        )
        return [
            _person(user, self.state(user_id, user.id))
            for user in found
            if user.id not in blocked and user_id not in user.blocked_user_ids
        ]
