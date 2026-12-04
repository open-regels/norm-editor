"""Route-level tests for POST /process_graph (RDF -> editor JSON).

The endpoint runs fully offline (RDF in -> editor JSON out), so it is exercised
end-to-end against the Turtle fixtures in fixtures/.
"""

from pathlib import Path

import pytest

import rdf_api.app

FIXTURES_DIR = Path(__file__).parent / "fixtures"
FIXTURES = sorted(str(p) for p in FIXTURES_DIR.glob("*.ttl"))


class TestProcessGraph:
    def test_rejects_a_wrong_content_type(self, client):
        resp = client.post(
            "/process_graph",
            data="<a> <b> <c> .",
            headers={"Content-Type": "application/json"},
        )
        assert resp.status_code == 400
        assert "Content-Type" in resp.get_json()["error"]

    def test_accepts_text_trig_as_well_as_text_turtle(self, client):
        resp = client.post(
            "/process_graph",
            data="<urn:s> <urn:p> <urn:o> .",
            headers={"Content-Type": "text/trig"},
        )
        assert resp.status_code == 200

    def test_converts_a_turtle_fixture_into_editor_task_json(self, client):
        turtle = (FIXTURES_DIR / "atomicNegatedFact.ttl").read_text()
        resp = client.post(
            "/process_graph", data=turtle, headers={"Content-Type": "text/turtle"}
        )
        assert resp.status_code == 200
        body = resp.get_json()
        assert body["type"] == "Task"
        assert isinstance(body["frames"], list) and len(body["frames"]) > 0
        assert all("typeId" in frame for frame in body["frames"])

    def test_malformed_turtle_returns_400(self, client):
        resp = client.post(
            "/process_graph",
            data="this is not valid turtle @@@",
            headers={"Content-Type": "text/turtle"},
        )
        assert resp.status_code == 400
        assert "error" in resp.get_json()

    def test_truncated_turtle_returns_400_json(self, client):
        # A fixture cut off mid-statement fails both the Turtle and the TriG parse;
        # the route must answer with a JSON error, not crash.
        turtle = (FIXTURES_DIR / "atomicNegatedFact.ttl").read_text()
        resp = client.post(
            "/process_graph",
            data=turtle[: len(turtle) // 2],
            headers={"Content-Type": "text/turtle"},
        )
        assert resp.status_code == 400
        assert resp.is_json
        assert "error" in resp.get_json()

    @pytest.mark.parametrize(
        "body", [b"<a> <b>", b'<a> <b> "unterminated', b"\xff\xfe not utf-8"]
    )
    def test_other_unparseable_input_returns_400_json(self, client, body):
        # rdflib raises IndexError / AssertionError for some truncated input and
        # decoding fails for non-UTF-8 bytes; all of that is the client's fault.
        resp = client.post(
            "/process_graph", data=body, headers={"Content-Type": "text/turtle"}
        )
        assert resp.status_code == 400
        assert "error" in resp.get_json()

    def test_conversion_failure_after_a_successful_parse_returns_500(
        self, client, monkeypatch
    ):
        def boom(graph):
            raise RuntimeError("secret internals")

        monkeypatch.setattr(rdf_api.app, "graph_to_task", boom)
        resp = client.post(
            "/process_graph",
            data="<http://a> <http://b> <http://c> .",
            headers={"Content-Type": "text/turtle"},
        )
        assert resp.status_code == 500
        assert resp.get_json() == {"error": "Conversion failed"}

    @pytest.mark.parametrize("fixture", FIXTURES, ids=lambda p: Path(p).name)
    def test_every_fixture_converts_without_error(self, client, fixture):
        # Characterisation smoke test: each fixtures/*.ttl should convert to a
        # non-empty result through the real pipeline.
        turtle = Path(fixture).read_text()
        resp = client.post(
            "/process_graph", data=turtle, headers={"Content-Type": "text/turtle"}
        )
        assert resp.status_code == 200, (
            f"{Path(fixture).name} failed: {resp.get_json()}"
        )
        body = resp.get_json()
        # result is either a task dict or a bare source doc; both are truthy JSON
        assert body
