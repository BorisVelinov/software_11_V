"""Чат: 1-на-1 и групов за пътуване и чат между приятели.

Четенето е от браузъра, записът е тук. Разговори и съобщения не се трият.
"""

import re

from app.core.errors import AppError, ForbiddenError, NotFoundError
from app.repositories.base import Database
from app.repositories.collections import (
    BookingRepository,
    ConversationRepository,
    MessageRepository,
    RateRepository,
    TripRepository,
    UserRepository,
)
from app.schemas.booking import BookingStatus
from app.schemas.common import utcnow
from app.schemas.social import (
    Conversation,
    ConversationCreate,
    ConversationType,
    Message,
    NotificationType,
    Participant,
)
from app.schemas.trip import Trip
from app.services.friends import FriendService, friendship_id
from app.services.notifications import NotificationService, trip_payload

PHONE_RE = re.compile(r"\+?\d(?:[\s\-()]?\d){8,}")
LINK_RE = re.compile(
    r"(?:https?://|www\.)\S+|\b[\w-]+\.(?:com|bg|net|org|me|io|eu|info)\b\S*", re.IGNORECASE
)
CONFIRMED = (BookingStatus.ACCEPTED, BookingStatus.COMPLETED)


def mask_contacts(text: str) -> str:
    return LINK_RE.sub("[скрит линк]", PHONE_RE.sub("[скрит телефон]", text))


class ConversationService:
    def __init__(self, db: Database, message_limit: int = 20) -> None:
        self.db = db
        self.message_limit = message_limit
        self.repo = ConversationRepository(db)
        self.trips = TripRepository(db)
        self.users = UserRepository(db)
        self.bookings = BookingRepository(db)
        self.rates = RateRepository(db)
        self.notifications = NotificationService(db)

    def _participants(self, ids: list[str]) -> dict[str, Participant]:
        result = {}
        for uid in ids:
            user = self.users.get(uid)
            if user:
                result[uid] = Participant(name=user.display_name, photo_url=user.photo_url)
        return result

    def _group_members(self, trip: Trip) -> list[str]:
        confirmed = self.bookings.find([("tripId", "==", trip.id)])
        passengers = [b.passenger_id for b in confirmed if b.status in CONFIRMED]
        return list(dict.fromkeys([trip.driver_id, *passengers]))

    def _open_friend(self, user_id: str, other_id: str) -> str:
        self._check_friends(user_id, other_id)
        conversation_id = f"friend_{friendship_id(user_id, other_id)}"
        if self.repo.get(conversation_id) is None:
            members = [user_id, other_id]
            self.repo.save(
                Conversation(
                    id=conversation_id,
                    type=ConversationType.FRIEND,
                    participant_ids=members,
                    participants=self._participants(members),
                )
            )
        return conversation_id

    def _check_friends(self, user_id: str, other_id: str) -> None:
        self._check_not_blocked(user_id, other_id)
        if not FriendService(self.db).are_friends(user_id, other_id):
            raise ForbiddenError("Можете да си пишете, след като станете приятели.")

    def open(self, user_id: str, data: ConversationCreate) -> str:
        if data.type == ConversationType.FRIEND:
            return self._open_friend(user_id, data.other_user_id)
        trip = self.trips.get(data.trip_id)
        if trip is None:
            raise NotFoundError("Пътуването не е намерено.")

        if data.type == ConversationType.GROUP:
            members = self._group_members(trip)
            if user_id not in members:
                raise ForbiddenError("Груповият чат е за потвърдените пътници.")
            conversation_id = f"{trip.id}_group"
        else:
            other = data.other_user_id or trip.driver_id
            if other == user_id:
                raise AppError("self_chat", "Не можете да пишете на себе си.")
            if trip.driver_id not in (user_id, other):
                raise ForbiddenError("Личният чат е между шофьора и пътник.")
            if user_id == trip.driver_id and not self.bookings.find(
                [("tripId", "==", trip.id), ("passengerId", "==", other)], limit=1
            ):
                raise ForbiddenError("Пътникът няма заявка за това пътуване.")
            self._check_not_blocked(user_id, other)
            members = [user_id, other]
            conversation_id = f"{trip.id}_{'_'.join(sorted(members))}"

        if self.repo.get(conversation_id) is None:
            self.repo.save(
                Conversation(
                    id=conversation_id,
                    type=data.type,
                    trip_id=trip.id,
                    participant_ids=members,
                    participants=self._participants(members),
                    title=f"{trip.origin_city} → {trip.destination_city}",
                )
            )
        elif data.type == ConversationType.GROUP:
            self.sync_group(trip.id)
        return conversation_id

    def sync_group(self, trip_id: str) -> None:
        """Добавя/премахва участници след промяна в резервациите."""
        conversation = self.repo.get(f"{trip_id}_group")
        trip = self.trips.get(trip_id)
        if conversation is None or trip is None:
            return
        members = self._group_members(trip)
        self.repo.update(
            conversation.id,
            {
                "participantIds": members,
                "participants": {
                    uid: value.model_dump(by_alias=True)
                    for uid, value in self._participants(members).items()
                },
            },
        )

    def _check_not_blocked(self, user_id: str, other_id: str) -> None:
        user = self.users.get(user_id)
        other = self.users.get(other_id)
        if (user and other_id in user.blocked_user_ids) or (
            other and user_id in other.blocked_user_ids
        ):
            raise ForbiddenError("Не можете да пишете на този потребител.")

    def _member_of(self, user_id: str, conversation_id: str) -> Conversation:
        conversation = self.repo.get(conversation_id)
        if conversation is None or user_id not in conversation.participant_ids:
            raise NotFoundError("Разговорът не е намерен.")
        return conversation

    def send(self, user_id: str, conversation_id: str, text: str) -> Message:
        conversation = self._member_of(user_id, conversation_id)
        trip = self.trips.get(conversation.trip_id)
        others = [uid for uid in conversation.participant_ids if uid != user_id]

        if conversation.type == ConversationType.FRIEND:
            self._check_friends(user_id, others[0])
        elif conversation.type == ConversationType.DIRECT and others:
            self._check_not_blocked(user_id, others[0])
            passenger = others[0] if trip and trip.driver_id == user_id else user_id
            confirmed = any(
                b.status in CONFIRMED
                for b in self.bookings.find(
                    [("tripId", "==", conversation.trip_id), ("passengerId", "==", passenger)]
                )
            )
            if not confirmed:
                text = mask_contacts(text)

        if not self.rates.hit(f"msg_{user_id}", self.message_limit):
            raise AppError("rate_limited", "Изпращате твърде много съобщения.", 429)

        message = Message(sender_id=user_id, text=text, read_by=[user_id])
        MessageRepository(self.db, conversation_id).save(message)

        def bump(tx: object) -> None:
            current = self.repo.get(conversation_id, tx)
            if current is None:
                return
            unread = dict(current.unread)
            for uid in others:
                unread[uid] = unread.get(uid, 0) + 1
            self.repo.update(
                conversation_id,
                {"lastMessage": text[:200], "lastMessageAt": utcnow(), "unread": unread},
                tx,
            )

        self.db.run_transaction(bump)

        sender = conversation.participants.get(user_id)
        for uid in others:
            payload = trip_payload(trip) if trip else {}
            self.notifications.notify(
                uid,
                NotificationType.NEW_MESSAGE,
                {
                    **payload,
                    "conversationId": conversation_id,
                    "actorName": sender.name if sender else "",
                },
                doc_id=f"msg_{conversation_id}_{uid}",
            )
        return message

    def mark_read(self, user_id: str, conversation_id: str) -> None:
        conversation = self._member_of(user_id, conversation_id)
        if conversation.unread.get(user_id):
            self.repo.update(conversation_id, {"unread": {**conversation.unread, user_id: 0}})
        messages = MessageRepository(self.db, conversation_id)
        for message in messages.find(order_by="createdAt", descending=True, limit=50):
            if user_id not in message.read_by:
                messages.update(message.id, {"readBy": [*message.read_by, user_id]})
        notification = self.notifications.repo.get(f"msg_{conversation_id}_{user_id}")
        if notification and not notification.read:
            self.notifications.repo.update(notification.id, {"read": True})
