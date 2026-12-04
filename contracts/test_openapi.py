"""The OpenAPI spec for the editor API must be valid, including its relative $refs."""

from pathlib import Path

import yaml
from openapi_spec_validator import validate

SPEC = Path(__file__).parent / "openapi.yaml"


def test_openapi_spec_is_valid():
    # base_uri makes the relative $ref to editor-task.schema.json resolve from disk.
    validate(yaml.safe_load(SPEC.read_text()), base_uri=SPEC.as_uri())


def test_documents_the_eight_gui_routes():
    paths = yaml.safe_load(SPEC.read_text())["paths"]
    for route in [
        "/api/predict",
        "/api/process_graph",
        "/api/process_and_save",
        "/api/getSources",
        "/api/getSource",
        "/api/getTask",
        "/api/getTasksFromTriply",
        "/api/saveTaskAtTriply",
    ]:
        assert route in paths
