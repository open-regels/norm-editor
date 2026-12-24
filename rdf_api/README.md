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
`requirements*.txt` files are generated lockfiles with a hash for every
package; do not edit them by hand. They are compiled for Linux.

```bash
python3.14 -m venv .venv
.venv/bin/pip install -r requirements.txt -r requirements-dev.txt
.venv/bin/python -m pytest -q
.venv/bin/flask --app "rdf_api.app:create_app()" run --port 5001
```

The hashes make pip refuse any package the files do not list. On Windows,
`click` and `pytest` also need `colorama`, which a file compiled on Linux does
not name, so there pip stops. Use WSL or a container, or install natively with
[uv](https://docs.astral.sh/uv/), which takes the same versions, adds
`colorama` and does not check the hashes:

```powershell
uv venv --python 3.14
uv pip install --no-verify-hashes -r requirements.txt -r requirements-dev.txt
.venv\Scripts\python -m pytest -q
```

Two of the tests in `tests/to_rdf/test_wrap_up.py` fail when git has checked the
files out with Windows line endings, because some expected texts have line breaks
in them. Clone with `git clone -c core.autocrlf=false <url>` to avoid that.

Regenerate the lockfiles after editing `pyproject.toml`, from the repository
root. It needs Docker only:

```bash
sh scripts/pip-compile.sh rdf_api                 # keeps the pinned versions
sh scripts/pip-compile.sh rdf_api -P rdflib       # upgrades one package
sh scripts/pip-compile.sh rdf_api --upgrade       # upgrades everything
```
