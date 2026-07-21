"""Route-level tests for the Flask endpoints in main.py.

The conversion (process_json_data) and the upload (send_data_to_triply) are
stubbed here so these tests stay hermetic and focus on the HTTP wiring and the
success/failure branching of each route. The conversion itself is covered by the
golden-file tests in test_wrap_up.py.
"""

import re

import pytest

import main


@pytest.fixture
def client():
    main.app.config.update(TESTING=True)
    return main.app.test_client()


class TestProcessAndSave:
    def test_returns_the_converted_rdf_as_trig(self, client, monkeypatch):
        captured = {}

        def fake_process(json_data, serialization_format=None, **kwargs):
            captured["json_data"] = json_data
            captured["serialization_format"] = serialization_format
            return "@prefix ex: <http://ex/> .\nex:a ex:b ex:c ."

        monkeypatch.setattr(main, "process_json_data", fake_process)

        resp = client.post("/process_and_save", json={"type": "Task"})

        assert resp.status_code == 200
        assert b"ex:a ex:b ex:c" in resp.data
        # the route must forward the request body and ask for trig serialization
        assert captured["json_data"] == {"type": "Task"}
        assert captured["serialization_format"] == "trig"


class TestProcessAndSend:
    def _stub_pipeline(self, monkeypatch, status_code, response_text="ok"):
        """Stub the whole pipeline; return a dict capturing what the sender received."""
        monkeypatch.setattr(main, "process_json_data", lambda *a, **k: "fake-rdf")
        monkeypatch.setattr(main, "get_api_token", lambda: "fake-token")
        sent = {}

        def fake_send(rdf_data, graph_id, api_token):
            sent.update(rdf_data=rdf_data, graph_id=graph_id, api_token=api_token)
            return status_code, response_text

        monkeypatch.setattr(main, "send_data_to_triply", fake_send)
        return sent

    def test_success_reports_the_generated_graph_id(self, client, monkeypatch):
        sent = self._stub_pipeline(monkeypatch, 200)

        resp = client.post("/process_and_send", json={"type": "Task"})

        assert resp.status_code == 200
        body = resp.get_json()
        assert body["message"] == "Data successfully sent to Triply"
        assert re.fullmatch(r"Graph_\d{14}_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", body["graph_id"])
        # the id reported to the client is exactly the one handed to the uploader
        assert sent["graph_id"] == body["graph_id"]
        assert sent["rdf_data"] == "fake-rdf"
        assert sent["api_token"] == "fake-token"

    def test_failure_propagates_status_code_and_details(self, client, monkeypatch):
        self._stub_pipeline(monkeypatch, 500, "upstream error")

        resp = client.post("/process_and_send", json={"type": "Task"})

        assert resp.status_code == 500
        body = resp.get_json()
        assert body["error"] == "Failed to send data"
        assert body["details"] == "upstream error"
