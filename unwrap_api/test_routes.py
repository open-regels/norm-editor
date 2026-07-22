"""Route-level tests for the Flask endpoints in app.py.

The core /process_graph endpoint runs fully offline (RDF in -> editor JSON out),
so it is exercised end-to-end against the Turtle fixtures in Tests/. The network
endpoints (/download_graph, /get_graph_names) are not covered here.
"""

import glob
from pathlib import Path

import pytest

import app as appmod

FIXTURES = sorted(glob.glob(str(Path(__file__).parent / "Tests" / "*.ttl")))


@pytest.fixture
def client():
    appmod.app.config.update(TESTING=True)
    return appmod.app.test_client()


class TestProcessGraph:
    def test_rejects_a_wrong_content_type(self, client):
        resp = client.post(
            "/process_graph", data="<a> <b> <c> .", headers={"Content-Type": "application/json"}
        )
        assert resp.status_code == 400
        assert "Content-Type" in resp.get_json()["error"]

    def test_accepts_text_trig_as_well_as_text_turtle(self, client):
        resp = client.post(
            "/process_graph", data="<urn:s> <urn:p> <urn:o> .", headers={"Content-Type": "text/trig"}
        )
        assert resp.status_code == 200

    def test_converts_a_turtle_fixture_into_editor_task_json(self, client):
        turtle = Path("Tests/atomicNegatedFact.ttl").read_text()
        resp = client.post("/process_graph", data=turtle, headers={"Content-Type": "text/turtle"})
        assert resp.status_code == 200
        body = resp.get_json()
        assert body["type"] == "Task"
        assert isinstance(body["frames"], list) and len(body["frames"]) > 0
        assert all("typeId" in frame for frame in body["frames"])

    def test_malformed_turtle_returns_500(self, client):
        resp = client.post(
            "/process_graph", data="this is not valid turtle @@@", headers={"Content-Type": "text/turtle"}
        )
        assert resp.status_code == 500
        assert "error" in resp.get_json()

    @pytest.mark.parametrize("fixture", FIXTURES, ids=lambda p: Path(p).name)
    def test_every_fixture_converts_without_error(self, client, fixture):
        # Characterisation smoke test: each Tests/*.ttl should convert to a
        # non-empty result through the real pipeline.
        turtle = Path(fixture).read_text()
        resp = client.post("/process_graph", data=turtle, headers={"Content-Type": "text/turtle"})
        assert resp.status_code == 200, f"{Path(fixture).name} failed: {resp.get_json()}"
        body = resp.get_json()
        # result is either a task dict or a bare source doc; both are truthy JSON
        assert body
