from __future__ import annotations

from fastapi.testclient import TestClient

from app import main
from app.db import Store


def manual_meal(name: str) -> dict:
    return {
        "components": [{
            "manualName": name,
            "quantity": 1,
            "calories": 100,
            "proteinG": 5,
            "totalFatG": 2,
            "totalCarbG": 15,
        }],
        "timestamp": "2026-09-10T12:00:00",
    }


def test_log_entries_are_isolated_and_owner_only_delete(tmp_path, monkeypatch) -> None:
    store = Store(str(tmp_path / "ownership.sqlite3"))
    monkeypatch.setattr(main, "store", store)
    client = TestClient(main.app)

    alice = {"X-Duke-NetID": "alice1"}
    bob = {"X-Duke-NetID": "bob2"}
    alice_entry = client.post("/api/log", headers=alice, json=manual_meal("Alice lunch"))
    bob_entry = client.post("/api/log", headers=bob, json=manual_meal("Bob lunch"))
    assert alice_entry.status_code == 200
    assert bob_entry.status_code == 200

    alice_log = client.get("/api/log?date=2026-09-10", headers=alice).json()
    bob_log = client.get("/api/log?date=2026-09-10", headers=bob).json()
    assert [entry["label"] for entry in alice_log["entries"]] == [None]
    assert alice_log["entries"][0]["components"][0]["itemName"] == "Alice lunch"
    assert bob_log["entries"][0]["components"][0]["itemName"] == "Bob lunch"

    entry_id = alice_entry.json()["id"]
    assert client.delete(f"/api/log/{entry_id}", headers=bob).status_code == 404
    assert client.delete(f"/api/log/{entry_id}", headers=alice).status_code == 200
    assert client.get("/api/log?date=2026-09-10", headers=alice).json()["entries"] == []


def test_invalid_netid_and_cors_contract(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(main, "store", Store(str(tmp_path / "validation.sqlite3")))
    client = TestClient(main.app)

    invalid = client.get("/api/log", headers={"X-Duke-NetID": "Bad NetID!"})
    assert invalid.status_code == 422
    assert invalid.json()["detail"] == main._INVALID_NETID_MESSAGE

    preflight = client.options(
        "/api/log",
        headers={
            "Origin": "https://example.replit.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-Duke-NetID,Content-Type",
        },
    )
    assert preflight.status_code == 200
    assert "x-duke-netid" in preflight.headers["access-control-allow-headers"].lower()