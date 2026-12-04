# RDF API

Converts between the Norm Editor's task JSON and RDF that follows the FLINT
ontology, in both directions. It replaces the former `unwrap_api` (RDF to JSON)
and `wrap_up_api` (JSON to RDF).

| Route | Body | Returns |
|-------|------|---------|
| `POST /process_graph` | Turtle or TriG (`Content-Type: text/turtle` or `text/trig`) | Editor task JSON (or a bare source document when the RDF holds exactly one source and nothing else) |
| `POST /process_and_save` | Editor task JSON | TriG |
| `GET /health` | | `{"status": "ok"}` |

nginx exposes the first two under `/api/`. The service listens on port 5001.

## Layout

- `rdf_api/vocab.py`: namespaces (equal to `contracts/namespaces.json`), fact
  subtypes, editor id to IRI rules and the Triply blank-node convention.
- `rdf_api/to_rdf.py`: `task_to_dataset(task)` and `task_to_trig(task)`.
- `rdf_api/from_rdf.py`: `parse_rdf(text)` and `graph_to_task(graph)`.
- `rdf_api/app.py`: `create_app(config)`, the Flask app factory.
- `tests/to_rdf/`, `tests/from_rdf/`: tests and fixtures for each direction.
  `tests/to_rdf/fixtures/expected/` holds the golden `.ttl` files (see
  `README-regeneration.md` there); `tests/to_rdf/fixtures/README.md` describes
  the fixtures. The notebooks next to the fixtures are where the conversions
  were first developed.
- `tests/test_round_trip.py`: JSON → RDF → JSON over `interpretations/` and the
  to_rdf fixtures, and a check of from_rdf's output against
  `contracts/editor-task.schema.json`. Expected differences are listed under
  "Known lossy fields" in `contracts/README.md`.
- `tests/manual/`: large examples for manual comparison; pytest skips them.

## Configuration

| Variable | Default | Purpose |
|----------|---------|---------|
| `ALLOWED_ORIGINS` | `http://localhost:8080` | Comma-separated CORS origins; empty means the default |
| `FLASK_DEBUG` | unset | `1` turns on Flask debug mode |

## Dependencies and tests

Dependencies are declared in `pyproject.toml` (runtime deps under
`[project.dependencies]`, test-only deps under the `dev` extra). The
`requirements*.txt` files are generated lockfiles; do not edit them by hand.

```bash
python3.14 -m venv .venv
.venv/bin/pip install -r requirements.txt -r requirements-dev.txt
.venv/bin/python -m pytest -q
.venv/bin/flask --app "rdf_api.app:create_app()" run --port 5001
```

Regenerate the lockfiles after editing `pyproject.toml` (needs `pip-tools`, on
the Python version of the Dockerfile):

```bash
pip-compile --allow-unsafe --output-file=requirements.txt pyproject.toml
pip-compile --allow-unsafe --extra=dev --output-file=requirements-dev.txt pyproject.toml
```
