"""Route-level tests for POST /process_and_save (editor JSON -> TriG).

The stubbed test keeps the HTTP wiring hermetic; the unstubbed one checks that
the real conversion comes back as TriG. The conversion itself is covered by the
golden-file tests in test_wrap_up.py.
"""

from rdflib import RDF, Dataset, URIRef

import rdf_api.app
from rdf_api.vocab import EDITOR, FLINT


class TestProcessAndSave:
    def test_returns_the_converted_rdf_as_trig(self, client, monkeypatch):
        captured = {}

        def fake_task_to_trig(json_data):
            captured["json_data"] = json_data
            return "@prefix ex: <http://ex/> .\nex:a ex:b ex:c ."

        monkeypatch.setattr(rdf_api.app, "task_to_trig", fake_task_to_trig)

        resp = client.post("/process_and_save", json={"type": "Task"})

        assert resp.status_code == 200
        assert resp.mimetype == "application/trig"
        assert b"ex:a ex:b ex:c" in resp.data
        # the route must forward the request body to the TriG serializer
        assert captured["json_data"] == {"type": "Task"}

    def test_serializes_a_real_task_as_trig(self, client):
        interpretation = "http://example.org/interpretation/1"
        task = {
            "interpretation": interpretation,
            "frames": [{"id": "f1", "typeId": "fact", "label": "F"}],
        }

        resp = client.post("/process_and_save", json=task)

        assert resp.status_code == 200
        dataset = Dataset()
        dataset.default_graph.parse(data=resp.get_data(as_text=True), format="trig")
        # the frame lives in the interpretation's named graph, not the default graph
        graphs = [
            g for _, _, _, g in dataset.quads((EDITOR.f1, RDF.type, FLINT.Fact, None))
        ]
        assert graphs == [URIRef(interpretation)]


class TestProcessAndSaveErrors:
    def test_non_json_body_returns_400_json(self, client):
        resp = client.post(
            "/process_and_save", data="not json", content_type="application/json"
        )
        assert resp.status_code == 400
        assert resp.is_json
        assert "error" in resp.get_json()

    def test_json_that_is_not_an_object_returns_400_json(self, client):
        resp = client.post("/process_and_save", json=[1, 2])
        assert resp.status_code == 400
        assert "error" in resp.get_json()

    def test_wrong_content_type_returns_400_json(self, client):
        resp = client.post("/process_and_save", data="x", content_type="text/plain")
        assert resp.status_code == 400
        assert resp.is_json

    def test_conversion_error_returns_500_json_without_details(
        self, client, monkeypatch
    ):
        def boom(json_data):
            raise RuntimeError("secret internals")

        monkeypatch.setattr(rdf_api.app, "task_to_trig", boom)
        resp = client.post("/process_and_save", json={"type": "Task"})
        assert resp.status_code == 500
        assert resp.get_json() == {"error": "Conversion failed"}
