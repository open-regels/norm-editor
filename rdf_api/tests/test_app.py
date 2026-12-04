"""App-level tests: route set, health check, request limit and CORS."""

import pytest

from rdf_api.app import create_app


def test_only_supported_routes_exist():
    rules = {r.rule for r in create_app().url_map.iter_rules()}
    assert rules - {"/static/<path:filename>"} == {
        "/process_graph",
        "/process_and_save",
        "/health",
    }


def test_health_reports_ok(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ok"}


def test_request_body_is_capped_at_200_mb():
    assert create_app().config["MAX_CONTENT_LENGTH"] == 200 * 1024 * 1024


def test_config_overrides_defaults():
    assert create_app({"MAX_CONTENT_LENGTH": 1024}).config["MAX_CONTENT_LENGTH"] == 1024


class TestCors:
    def test_allows_the_default_origin(self, client):
        resp = client.get("/health", headers={"Origin": "http://localhost:8080"})
        assert (
            resp.headers.get("Access-Control-Allow-Origin") == "http://localhost:8080"
        )

    def test_rejects_an_unknown_origin(self, client):
        resp = client.get("/health", headers={"Origin": "https://evil.example"})
        assert "Access-Control-Allow-Origin" not in resp.headers

    def test_allows_each_configured_origin(self, monkeypatch):
        monkeypatch.setenv("ALLOWED_ORIGINS", "https://a.example, https://b.example")
        client = create_app().test_client()
        for origin in ("https://a.example", "https://b.example"):
            resp = client.get("/health", headers={"Origin": origin})
            assert resp.headers.get("Access-Control-Allow-Origin") == origin
        resp = client.get("/health", headers={"Origin": "http://localhost:8080"})
        assert "Access-Control-Allow-Origin" not in resp.headers

    @pytest.mark.parametrize("value", ["", " , "])
    def test_empty_allowed_origins_falls_back_to_the_default(self, monkeypatch, value):
        monkeypatch.setenv("ALLOWED_ORIGINS", value)
        client = create_app().test_client()
        resp = client.get("/health", headers={"Origin": "http://localhost:8080"})
        assert (
            resp.headers.get("Access-Control-Allow-Origin") == "http://localhost:8080"
        )
