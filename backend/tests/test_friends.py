import httpx
import pytest

from app.repositories.base import Database
from app.repositories.collections import NotificationRepository
from tests.factories import make_user


def as_user(uid: str) -> dict[str, str]:
    return {"X-Test-User": uid}


@pytest.fixture(autouse=True)
def people(db: Database) -> None:
    for uid in ("ana", "boris", "eve"):
        make_user(db, uid)


async def befriend(client: httpx.AsyncClient) -> None:
    await client.post("/api/friends/boris", headers=as_user("ana"))
    await client.post("/api/friends/ana", headers=as_user("boris"))


async def open_chat(client: httpx.AsyncClient, uid: str, other: str) -> httpx.Response:
    return await client.post(
        "/api/conversations", json={"type": "friend", "otherUserId": other}, headers=as_user(uid)
    )


async def test_request_and_accept(client: httpx.AsyncClient, db: Database) -> None:
    sent = await client.post("/api/friends/boris", headers=as_user("ana"))
    assert sent.json() == {"friendship": "outgoing"}
    # Повторна покана не променя нищо и не приема вместо другия.
    again = await client.post("/api/friends/boris", headers=as_user("ana"))
    assert again.json() == {"friendship": "outgoing"}

    waiting = (await client.get("/api/friends", headers=as_user("boris"))).json()
    assert [p["id"] for p in waiting["incoming"]] == ["ana"] and waiting["friends"] == []

    accepted = await client.post("/api/friends/ana", headers=as_user("boris"))
    assert accepted.json() == {"friendship": "friends"}
    for uid, other in (("ana", "boris"), ("boris", "ana")):
        data = (await client.get("/api/friends", headers=as_user(uid))).json()
        assert [p["id"] for p in data["friends"]] == [other]
        assert data["incoming"] == data["outgoing"] == []

    kinds = {(n.user_id, n.type.value) for n in NotificationRepository(db).find()}
    assert kinds == {("boris", "friend_requested"), ("ana", "friend_accepted")}


async def test_invalid_requests(client: httpx.AsyncClient) -> None:
    assert (await client.post("/api/friends/ana", headers=as_user("ana"))).status_code == 400
    assert (await client.post("/api/friends/nobody", headers=as_user("ana"))).status_code == 404
    assert (await client.get("/api/friends")).status_code == 401


async def test_profile_shows_friendship(client: httpx.AsyncClient) -> None:
    await client.post("/api/friends/boris", headers=as_user("ana"))

    async def state(profile: str, viewer: str | None) -> str:
        headers = as_user(viewer) if viewer else {}
        return (await client.get(f"/api/users/{profile}", headers=headers)).json()["friendship"]

    assert await state("boris", "ana") == "outgoing"
    assert await state("ana", "boris") == "incoming"
    assert await state("ana", "eve") == "none"
    assert await state("ana", None) == "none"


async def test_friends_chat_without_trip(client: httpx.AsyncClient) -> None:
    assert (await open_chat(client, "ana", "boris")).status_code == 403
    await client.post("/api/friends/boris", headers=as_user("ana"))
    assert (await open_chat(client, "ana", "boris")).status_code == 403  # само покана

    await client.post("/api/friends/ana", headers=as_user("boris"))
    first = (await open_chat(client, "ana", "boris")).json()["id"]
    assert (await open_chat(client, "boris", "ana")).json()["id"] == first  # един общ чат

    url = f"/api/conversations/{first}/messages"
    sent = await client.post(url, json={"text": "Звънни на 0888 123 456"}, headers=as_user("ana"))
    assert "0888 123 456" in sent.json()["text"]
    outsider = await client.post(url, json={"text": "здрасти"}, headers=as_user("eve"))
    assert outsider.status_code == 404


async def test_history_survives_unfriending(client: httpx.AsyncClient, db: Database) -> None:
    from app.repositories.collections import MessageRepository

    await befriend(client)
    chat = (await open_chat(client, "ana", "boris")).json()["id"]
    url = f"/api/conversations/{chat}/messages"
    await client.post(url, json={"text": "здравей"}, headers=as_user("ana"))

    await client.delete("/api/friends/ana", headers=as_user("boris"))
    refused = await client.post(url, json={"text": "пак аз"}, headers=as_user("ana"))
    assert refused.status_code == 403

    await befriend(client)
    assert (await open_chat(client, "ana", "boris")).json()["id"] == chat
    assert [m.text for m in MessageRepository(db, chat).find()] == ["здравей"]


async def test_block_ends_friendship(client: httpx.AsyncClient) -> None:
    await befriend(client)
    await client.post("/api/users/ana/block", headers=as_user("boris"))
    assert (await client.get("/api/friends", headers=as_user("ana"))).json()["friends"] == []
    assert (await client.post("/api/friends/boris", headers=as_user("ana"))).status_code == 403


async def test_search(client: httpx.AsyncClient, db: Database) -> None:
    make_user(db, "new", display_name="Boris New", onboarded=False)
    make_user(db, "percent", display_name="100% Boris")

    async def names(q: str, uid: str = "ana") -> list[str]:
        response = await client.get("/api/friends/search", params={"q": q}, headers=as_user(uid))
        return [item["name"] for item in response.json()["items"]]

    assert await names("bori") == ["100% Boris", "Boris"]
    assert await names("0%") == ["100% Boris"]  # % не е заместващ знак
    assert await names("ana") == []  # без самия потребител
    await client.post("/api/users/ana/block", headers=as_user("boris"))
    assert await names("bori") == ["100% Boris"]
    missing = await client.get("/api/friends/search", params={"q": "a"}, headers=as_user("ana"))
    assert missing.status_code == 422


async def test_search_by_exact_email(client: httpx.AsyncClient, db: Database) -> None:
    make_user(db, "new", display_name="Нова", onboarded=False)

    async def find(q: str) -> list[dict[str, str]]:
        response = await client.get("/api/friends/search", params={"q": q}, headers=as_user("ana"))
        return response.json()["items"]  # type: ignore[no-any-return]

    found = await find(" New@Example.com ")
    assert [item["id"] for item in found] == ["new"]
    assert "email" not in found[0]
    assert await find("new@example") == []  # част от имейл не стига
    assert await find("@example.com") == []
    assert await find("Нова") == []
    assert (await client.post("/api/friends/new", headers=as_user("ana"))).status_code == 200


async def test_deleted_account_leaves_friends(client: httpx.AsyncClient) -> None:
    await befriend(client)
    deleted = await client.delete("/api/me", headers=as_user("ana"))
    assert deleted.status_code == 200, deleted.text
    assert (await client.get("/api/friends", headers=as_user("boris"))).json()["friends"] == []


async def test_conversation_needs_target(client: httpx.AsyncClient) -> None:
    for body in ({"type": "friend"}, {"type": "direct"}, {"type": "group"}):
        response = await client.post("/api/conversations", json=body, headers=as_user("ana"))
        assert response.status_code == 422, body
