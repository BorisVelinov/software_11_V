"""Профили, автомобили, блокиране и изтриване на акаунт."""

import contextlib
from collections.abc import Callable

from app.core.errors import AppError, NotFoundError
from app.core.security import CurrentUser
from app.repositories.base import Database
from app.repositories.collections import (
    BookingRepository,
    ConversationRepository,
    FriendshipRepository,
    MessageRepository,
    NotificationRepository,
    SavedSearchRepository,
    TripRepository,
    UserRepository,
    VehicleRepository,
)
from app.schemas.booking import HOLDING
from app.schemas.social import FriendshipState, PublicProfile
from app.schemas.trip import TripStatus
from app.schemas.user import Badges, Me, ProfileUpdate, User
from app.schemas.vehicle import PublicVehicle, Vehicle, VehicleInput
from app.services.bookings import BookingService
from app.services.friends import FriendService
from app.services.reviews import ReviewService
from app.services.trips import TripService, require_adult_driver

MAX_VEHICLES = 5
DELETED_NAME = "Изтрит потребител"


class UserService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.users = UserRepository(db)

    def get_or_create(self, identity: CurrentUser) -> User:
        user = self.users.get(identity.uid)
        if user is None:
            user = self.users.save(
                User(
                    id=identity.uid,
                    display_name=identity.name or identity.email.split("@")[0],
                    photo_url=identity.picture,
                    email=identity.email,
                    email_verified=identity.email_verified,
                )
            )
        elif user.email_verified != identity.email_verified:
            user.email_verified = identity.email_verified
            self.users.update(user.id, {"emailVerified": identity.email_verified})
        return user

    def me(self, identity: CurrentUser) -> Me:
        return Me(**self.get_or_create(identity).model_dump(), is_admin=identity.admin)

    def update_profile(self, identity: CurrentUser, data: ProfileUpdate) -> Me:
        user = self.get_or_create(identity)
        fields = data.model_dump(by_alias=True)
        fields["photoURL"] = data.photo_url or user.photo_url
        fields["onboarded"] = True
        self.users.update(user.id, fields)
        TripService(self.db).refresh_driver_snapshot(user.id)
        return self.me(identity)

    def vehicles(self, user_id: str) -> list[Vehicle]:
        return VehicleRepository(self.db, user_id).find()

    def save_vehicle(self, user_id: str, data: VehicleInput, vehicle_id: str = "") -> Vehicle:
        require_adult_driver(self.users.get(user_id))
        repo = VehicleRepository(self.db, user_id)
        if vehicle_id:
            current = repo.get(vehicle_id)
            if current is None:
                raise NotFoundError("Автомобилът не е намерен.")
            return repo.save(
                Vehicle(id=vehicle_id, created_at=current.created_at, **data.model_dump())
            )
        if len(repo.find()) >= MAX_VEHICLES:
            raise AppError("too_many", f"Можете да добавите до {MAX_VEHICLES} автомобила.")
        return repo.save(Vehicle(**data.model_dump()))

    def delete_vehicle(self, user_id: str, vehicle_id: str) -> None:
        in_use = any(
            trip.vehicle_id == vehicle_id and trip.status in (TripStatus.ACTIVE, TripStatus.FULL)
            for trip in TripRepository(self.db).find([("driverId", "==", user_id)])
        )
        if in_use:
            raise AppError("vehicle_in_use", "Колата участва в предстоящо пътуване.")
        VehicleRepository(self.db, user_id).delete(vehicle_id)

    def public_profile(self, user_id: str, viewer_id: str | None) -> PublicProfile:
        user = self.users.get(user_id)
        if user is None or user.disabled:
            raise NotFoundError("Потребителят не е намерен.")
        viewer = self.users.get(viewer_id) if viewer_id else None
        return PublicProfile(
            id=user.id,
            display_name=user.display_name,
            photo_url=user.photo_url,
            city=user.city,
            bio=user.bio,
            member_since=user.created_at,
            languages=user.languages,
            rating_as_driver=user.rating_as_driver,
            rating_as_passenger=user.rating_as_passenger,
            badges=Badges(
                email=user.email_verified,
                phone=user.phone_verified,
                photo=bool(user.photo_url),
            ),
            preferences=user.preferences,
            vehicles=[PublicVehicle.model_validate(v.model_dump()) for v in self.vehicles(user_id)],
            trips_completed=user.trips_completed,
            cancellation_rate=user.cancellation_rate,
            reviews=ReviewService(self.db).for_user(user_id),
            blocked_by_me=bool(viewer and user_id in viewer.blocked_user_ids),
            friendship=(
                FriendService(self.db).state(viewer.id, user_id) if viewer else FriendshipState.NONE
            ),
        )

    def set_block(self, identity: CurrentUser, target_id: str, blocked: bool) -> None:
        if target_id == identity.uid:
            raise AppError("self_block", "Не можете да блокирате себе си.")
        if self.users.get(target_id) is None:
            raise NotFoundError("Потребителят не е намерен.")
        user = self.get_or_create(identity)
        ids = [uid for uid in user.blocked_user_ids if uid != target_id]
        if blocked:
            ids.append(target_id)
            FriendService(self.db).remove(user.id, target_id)
        self.users.update(user.id, {"blockedUserIds": ids})

    def delete_account(self, user_id: str, delete_auth_and_files: Callable[[str], None]) -> None:
        """Отменя предстоящите пътувания, трие личните данни и анонимизира историята."""
        trips = TripService(self.db)
        for trip in TripRepository(self.db).find([("driverId", "==", user_id)]):
            if trip.status in (TripStatus.ACTIVE, TripStatus.FULL):
                trips.cancel(trip.id, user_id)

        bookings = BookingService(self.db)
        booking_repo = BookingRepository(self.db)
        for booking in booking_repo.find([("passengerId", "==", user_id)]):
            if booking.status in HOLDING:
                # При вече тръгнало пътуване остава само анонимизираният запис.
                with contextlib.suppress(AppError):
                    bookings.cancel(booking.id, user_id)
            booking_repo.update(
                booking.id, {"passengerName": DELETED_NAME, "passengerPhotoURL": "", "note": ""}
            )

        anonymous = {
            "name": DELETED_NAME,
            "photoURL": "",
            "rating": 0,
            "ratingCount": 0,
            "verified": False,
        }
        trip_repo = TripRepository(self.db)
        for trip in trip_repo.find([("driverId", "==", user_id)]):
            trip_repo.update(trip.id, {"driverSnapshot": anonymous, "note": ""})

        conversations = ConversationRepository(self.db)
        for conversation in conversations.find([("participantIds", "array_contains", user_id)]):
            messages = MessageRepository(self.db, conversation.id)
            for message in messages.find([("senderId", "==", user_id)]):
                messages.update(message.id, {"text": "[изтрито съобщение]"})
            participants = {
                uid: value.model_dump(by_alias=True)
                for uid, value in conversation.participants.items()
            }
            participants[user_id] = {"name": DELETED_NAME, "photoURL": ""}
            conversations.update(conversation.id, {"participants": participants, "lastMessage": ""})

        vehicles = VehicleRepository(self.db, user_id)
        for vehicle in vehicles.find():
            vehicles.delete(vehicle.id)
        searches = SavedSearchRepository(self.db)
        for search in searches.find([("userId", "==", user_id)]):
            searches.delete(search.id)
        friendships = FriendshipRepository(self.db)
        for friendship in friendships.find([("userIds", "array_contains", user_id)]):
            friendships.delete(friendship.id)
        notifications = NotificationRepository(self.db)
        for item in notifications.find([("userId", "==", user_id)]):
            notifications.delete(item.id)

        user = self.users.get(user_id)
        if user:
            self.users.save(
                User(
                    id=user_id,
                    display_name=DELETED_NAME,
                    disabled=True,
                    created_at=user.created_at,
                )
            )
        delete_auth_and_files(user_id)
