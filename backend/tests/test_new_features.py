"""Repository browser, stats, API-key management, config flags and database-backed approvals/cancels."""
from __future__ import annotations

import dataclasses
import threading
import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app
from app.runner import Runner
from .conftest import FakeLLM, turn, wait_run


def demo(client, name="pagination"):
    r = client.post("/api/sessions", json={"demo": name})
    assert r.status_code == 201, r.text
    return r.json()["id"]


class TestRepositoryBrowser:
    def test_tree_lists_files_but_hides_secrets(self, client, settings):
        sid = demo(client)
        (Path(settings.workspace_dir) / sid / "repo" / ".env").write_text("TOKEN=x\n")
        paths = [f["path"] for f in client.get(f"/api/sessions/{sid}/tree").json()["files"]]
        assert "shop/pagination.py" in paths and "tests/test_pagination.py" in paths
        assert ".env" not in paths and not any(p.startswith(".git/") for p in paths)

    def test_file_viewer_reads_text(self, client):
        sid = demo(client)
        r = client.get(f"/api/sessions/{sid}/file", params={"path": "shop/pagination.py"}).json()
        assert r["path"] == "shop/pagination.py" and "def paginate" in r["content"] and r["lines"] == 12

    def test_file_viewer_refuses_secrets_traversal_and_missing(self, client, settings):
        sid = demo(client)
        (Path(settings.workspace_dir) / sid / "repo" / ".env").write_text("TOKEN=x\n")
        assert client.get(f"/api/sessions/{sid}/file", params={"path": ".env"}).status_code == 403
        assert client.get(f"/api/sessions/{sid}/file", params={"path": "../../etc/passwd"}).status_code == 403
        assert client.get(f"/api/sessions/{sid}/file", params={"path": ".git/config"}).status_code == 403
        assert client.get(f"/api/sessions/{sid}/file", params={"path": "nope.py"}).status_code == 404

    def test_other_visitors_cannot_browse(self, client):
        sid = demo(client)
        other = TestClient(client.app)
        assert other.get(f"/api/sessions/{sid}/tree").status_code == 404
        assert other.get(f"/api/sessions/{sid}/file", params={"path": "shop/pagination.py"}).status_code == 404


class TestStatsAndConfig:
    def test_stats_are_per_owner(self, client):
        sid = demo(client)
        rid = client.post(f"/api/sessions/{sid}/runs", json={"task": "Fix the pagination bug", "approval_mode": "auto"}).json()["id"]
        wait_run(client, rid)
        s = client.get("/api/stats").json()
        assert s["runs"] == 1 and s["completed"] == 1 and s["tests_passed"] == 1 and s["lines_changed"] == 2
        assert TestClient(client.app).get("/api/stats").json()["runs"] == 0

    def test_config_reports_oauth_only_when_configured(self, settings):
        with TestClient(create_app(dataclasses.replace(settings, github_client_id="abc"))) as c:
            assert c.get("/api/config").json()["oauth_providers"] == []          # auth is off in demo mode
        assert "email_delivery" in TestClient(create_app(settings)).get("/api/config").json()


class TestDatabaseBackedApprovals:
    """A queue worker runs the agent in another process; the web process must still decide and cancel."""

    def _worker_runner(self, client, settings):
        return Runner(settings, client.app_state.db, recover_on_start=False)

    def test_decision_reaches_a_gate_waiting_in_another_process(self, client, settings):
        sid = demo(client)
        web = client.app_state.runner
        db = client.app_state.db
        session = db.get_session(sid)
        run = db.create_run(sid, "Fix the pagination bug", "ask", "live", "fake-model")
        turns = [turn("", ("run_tests", {"command": "pytest -q"})), turn("", ("finish", {"summary": "ran"}))]
        worker = self._worker_runner(client, settings)
        t = threading.Thread(target=worker._run_thread, args=(run["id"], session, "Fix it", "ask", FakeLLM(turns), True), daemon=True)
        t.start()
        deadline = time.time() + 10
        while time.time() < deadline and not db.list_approvals(run["id"]):
            time.sleep(0.05)
        aid = db.list_approvals(run["id"])[0]["id"]
        assert aid not in web._waiters                       # the gate lives in the "worker"
        r = client.post(f"/api/approvals/{aid}", json={"approved": True, "note": "go"})
        assert r.status_code == 200 and r.json()["status"] == "approved"
        t.join(15)
        assert db.get_run(run["id"])["status"] == "completed"
        assert client.post(f"/api/approvals/{aid}", json={"approved": True}).status_code == 409

    def test_cancel_reaches_a_run_in_another_process(self, client, settings):
        sid = demo(client)
        db = client.app_state.db
        session = db.get_session(sid)
        run = db.create_run(sid, "Fix the pagination bug", "ask", "live", "fake-model")
        turns = [turn("", ("run_tests", {"command": "pytest -q"}))]
        worker = self._worker_runner(client, settings)
        t = threading.Thread(target=worker._run_thread, args=(run["id"], session, "Fix it", "ask", FakeLLM(turns), True), daemon=True)
        t.start()
        deadline = time.time() + 10
        while time.time() < deadline and not db.list_approvals(run["id"]):
            time.sleep(0.05)
        assert client.post(f"/api/runs/{run['id']}/cancel").status_code == 200
        t.join(15)
        assert db.get_run(run["id"])["status"] == "cancelled"
        assert client.post(f"/api/runs/{run['id']}/cancel").status_code == 409

    def test_one_active_run_per_repo_even_across_processes(self, client):
        sid = demo(client)
        client.app_state.db.create_run(sid, "a queued run", "ask", "live", "m")
        r = client.post(f"/api/sessions/{sid}/runs", json={"task": "Another task here", "approval_mode": "auto"})
        assert r.status_code == 409


def test_api_keys_can_be_listed_and_revoked(tmp_path):
    base = load_settings()
    s = dataclasses.replace(base, data_dir=tmp_path / "d", workspace_dir=tmp_path / "d" / "w", database_path=tmp_path / "l.db",
                            database_url=f"sqlite:///{tmp_path / 'auth.db'}", auth_required=True, auth_auto_create=True,
                            jwt_secret="test-secret", cors_origins=())
    with TestClient(create_app(s)) as c:
        c.post("/api/auth/signup", json={"email": "k@example.com", "password": "a-very-long-password"})
        raw = c.post("/api/auth/api-keys", json={"name": "CI"}).json()["key"]
        keys = c.get("/api/auth/api-keys").json()["keys"]
        assert [k["name"] for k in keys] == ["CI"] and raw not in str(keys)
        assert TestClient(c.app).get("/api/sessions", headers={"X-API-Key": raw}).status_code == 200
        assert c.delete(f"/api/auth/api-keys/{keys[0]['id']}").status_code == 204
        assert c.get("/api/auth/api-keys").json()["keys"] == []
        assert TestClient(c.app).get("/api/sessions", headers={"X-API-Key": raw}).status_code == 401
        assert c.delete(f"/api/auth/api-keys/{keys[0]['id']}").status_code == 404
