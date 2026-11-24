# Code Quality & Shared Libraries Improvement Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the security leaks, fix the live bugs found in review, and put the duplicated logic in the five services into shared code with one documented API contract.

**Architecture:** First stop the leaks (Phase 0) and fix bugs behind failing tests (Phase 1). Then pull the shared knowledge (RDF namespaces, the editor JSON model, Triply access, HTTP plumbing) out of the services, where it is copy-pasted today, into one place per language, backed by a JSON Schema contract and JSON→RDF→JSON round-trip tests (Phases 2–3). Finish with lint, CI and Docker hardening so the gains stick (Phase 4).

**Tech Stack:** Vue 3 + Quasar + Pinia (gui), Express 4 + N3 + @triply/triplydb (backend), Flask + rdflib + PyLD (unwrap_api, wrap_up_api), Flask + transformers/torch (nlp_api), nginx, GitLab CI, Azure Container Apps (Bicep).

**Spec:** None exists. This plan comes from a code review of `main` at `829584e` (2026-11-23). The findings below act as the spec.

## Global Constraints

- Keep every route the GUI calls today working throughout: `/api/predict`, `/api/process_graph`, `/api/process_and_save`, `/api/getSources`, `/api/getSource`, `/api/getTask`, `/api/getTasksFromTriply`, `/api/saveTaskAtTriply`. Renames get an alias first and the old path is removed later.
- Interpretation files in `interpretations/` and fixtures in `wrap_up_api/Tests/*.json` / `unwrap_api/Tests/*.ttl` must still load. They are the backwards-compatibility corpus.
- Keep the legacy fields: `subTypeId` (deprecated, still read), `actorId` on claim_duty (alias of `claimantId`).
- Commits follow Conventional Commits; `.githooks/commit-msg` enforces it.
- Python runtime is 3.14 everywhere (requirements are already compiled with 3.14). Node is 24.
- No secret ever goes into a tracked file, a container image, or a log line.

## Review Focus

1. **Frame without `id`/`typeId` in wrap-up input.** It must be skipped with a warning. Today it silently takes the previous frame's IRI and type (`wrap_up_api/main.py:323-340`). Test in Task 1.4.
2. **Comment with no `createdAt`.** Unwrap must still return the frame. Today `sort` calls `isoparse(None)` and the whole request returns 500 (`unwrap_api/app.py:208-212`). Test in Task 1.3.
3. **Triply down or token invalid during save/load.** The backend must answer a JSON error with a non-2xx status. Today `getTask` and `saveTaskAtTriply` have no try/catch, so the request hangs on an unhandled rejection. Test in Task 1.1.
4. **Round-trip drift.** Saving and reloading a task must give back the same frames. No test checks this today. Task 3.2.
5. **Unknown `typeId`.** Wrap-up must reject it or keep it as a plain Fact. Today `getattr(Flint, type_value.capitalize())` invents an arbitrary class. Test in Task 1.4.

---

## Phase 0 — Security (do today, before anything else)

### Task 0.1: Rotate the leaked credentials *(manual, owner)*

**Findings:**
- The live Triply API token is committed at HEAD in `gui/public/development.json`, first added in commit `7d4602e` (2026-06-02). Files in `gui/public/` are copied into `dist/spa`, so the deployed site serves the token at `/development.json`. The repo is also mirrored to `github.com/open-regels/norm-editor`.
- `secret-deploy-acceptance.sh` (untracked) holds that same token plus the ACR registry password in plaintext. `.gitignore` only covers `secret-deploy.sh`, so a `git add .` would commit it.
- `wrap_up_api/main.py:677-679` prints `TRIPLY_KEY_R` to stdout on every `/process_and_send` call, so it lands in container logs.

- [ ] **Step 1:** Revoke the Triply token in the TriplyDB account and issue a new one. Rotate the ACR registry password.
- [ ] **Step 2:** Put the new values only in GitLab CI/CD masked variables and the Container App secrets, never in a script.
- [ ] **Step 3:** Decide on history rewrite (`git filter-repo --path gui/public/development.json --invert-paths`) for GitLab and the GitHub mirror. Rotation is the real fix; a rewrite only stops the noise.

### Task 0.2: Remove secrets from the tree and block their return

**Files:**
- Delete: `gui/public/development.json` (no code reads it: `git grep development.json` finds nothing)
- Modify: `.gitignore`
- Modify: `wrap_up_api/main.py:676-679`
- Modify: `.gitlab-ci.yml` (new `secret_scan` job)
- Move: `secret-deploy-acceptance.sh`, `secret-deploy.sh` → read values from env / `az keyvault secret show` instead of inline exports

- [ ] **Step 1:** Add to `.gitignore`: `secret-*.sh`, `*.pfx`, `*.pem`, `gui/public/development.json`.
- [ ] **Step 2:** Replace `get_api_token()` in wrap_up_api with a version that only does `return os.getenv("TRIPLY_KEY_R")` (no prints).
- [ ] **Step 3:** Add a CI job `secret_scan` in stage `test` with image `zricethezav/gitleaks:latest` and `gitleaks detect --source . --no-banner --redact`. Expected: passes once Task 0.1 Step 3 is done or the old commit is allow-listed by fingerprint.
- [ ] **Step 4:** Commit `fix(security): remove committed Triply token and stop logging it`.

### Task 0.3: Stop shipping debug/dev settings to production

**Files:** `backend/Dockerfile` (drop `ENV DEBUG=express:*`), `backend/src/app.js:33-38`, `nlp_api/API_NLP/app.py:134-135`, `unwrap_api/app.py:627-628,669-670`, `wrap_up_api/main.py:725-726`

- [ ] **Step 1:** Set CORS `origin` from env `ALLOWED_ORIGINS` (comma-separated), defaulting to `http://localhost:8080`. Drop every per-route `cors(corsOptions)` / `@cross_origin(origins="*")`; app-level CORS already covers them.
- [ ] **Step 2:** Lower `bodyParser.json({ limit: '10gb' })` to `'200mb'`, under nginx's `client_max_body_size 500M`. Lower wrap_up `MAX_CONTENT_LENGTH` from 1 GB to the same 200 MB.
- [ ] **Step 3:** Change `debug=True` to `debug=os.getenv("FLASK_DEBUG") == "1"`.
- [ ] **Step 4:** Commit `fix(security): restrict CORS, body limits and debug mode`.

---

## Phase 1 — Fix live bugs (test first, one commit each)

### Task 1.1: Backend route robustness

**Files:**
- Modify: `backend/src/app.js`
- Test: `backend/test/unit/routes.test.js`

Bugs:
- `/api/nlp/models` calls `os.environ.get(...)`, which is Python syntax, so `os` is undefined in Node and every call throws. The GUI never calls this route. **Delete it.**
- `app.listen` runs on import, even though the comment at line 316 says it doesn't. Tests that import `app` open port 3000.
- `getTask` and `saveTaskAtTriply` have no try/catch.
- `getSource` builds the Triply client without `url`, unlike the other routes.
- `getTask` double-encodes the body (`res.json(JSON.stringify(...))`) and the GUI `JSON.parse`s it again (`ApiServices.js:203`).

- [ ] **Step 1: Write failing tests**

```js
it('getTask returns 502 JSON when Triply rejects', async () => {
  mockTriply.getAccount.mockRejectedValue(new Error('down'))
  const res = await inject(app, { method: 'POST', url: '/api/getTask', payload: { iri: 'x' } })
  expect(res.statusCode).toBe(502)
  expect(res.json()).toEqual({ message: expect.stringContaining('down') })
})
it('saveTaskAtTriply returns 502 JSON when Triply rejects', /* same shape */)
it('getTask body is an object, not a JSON string', async () => {
  // happy path with mocked dataset
  expect(typeof res.json()).toBe('object')
  expect(res.json()).toHaveProperty('task')
})
it('importing app does not listen', () => { expect(listenSpy).not.toHaveBeenCalled() })
```

- [ ] **Step 2:** Run `cd backend && npm test`. Expected: the 4 new tests FAIL.
- [ ] **Step 3:** Move `app.listen` into `backend/src/server.js` (new entry point; update `package.json` `start`/`dev` and the Dockerfile CMD). Wrap each handler in an `asyncHandler(fn)` helper and add one error middleware `(err, req, res, next) => res.status(err.status ?? 502).json({ message: err.message })`. In `getTask`, return `res.json({ message, task })` and drop `JSON.parse` in `gui/src/services/ApiServices.js:getTaskFromTriply`.
- [ ] **Step 4:** Run `cd backend && npm test && cd ../gui && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `fix(backend): handle Triply errors, stop listening on import, single-encode getTask`.

### Task 1.2: Remove dead/broken unwrap_api routes

**Files:** `unwrap_api/app.py`, `unwrap_api/test_routes.py`

Neither the GUI nor nginx calls `/get_graph_names` (it references an undefined `graph_iri`, so it always fails), `/download_graph/...`, or `/process_and_download_graph/...` (it passes a `BytesIO` to `process_rdf_data`, which then calls `open()` on it). The mid-file `if __name__ == '__main__'` at line 627 also stops the last route from registering under `python app.py`.

- [ ] **Step 1:** Add the test `test_only_supported_routes_exist`, asserting `{r.rule for r in app.url_map.iter_rules()} - {'/static/<path:filename>'} == {'/', '/process_graph'}`. Run `pytest` → FAIL.
- [ ] **Step 2:** Delete the three routes, `get_api_token`, `TRIPLY_URL`, the `gzip`/`send_file` imports and the first `__main__` block. Change `process_rdf_data(file_path, graph=None)` to `process_rdf_data(graph: Graph) -> dict` and update callers.
- [ ] **Step 3:** Replace the bare `except:` in `data_to_graph` with `except rdflib.plugins.parsers.notation3.BadSyntax:`.
- [ ] **Step 4:** Run `pytest` → PASS. Commit `refactor(unwrap-api): remove unused Triply download routes`.

### Task 1.3: Unwrap handles comments without timestamps

**Files:** `unwrap_api/app.py:192-212`, Test: `unwrap_api/test_helpers.py`, Fixture: `unwrap_api/Tests/comment_no_timestamp.ttl`

- [ ] **Step 1:** Write `test_comment_without_activity_time_is_kept`. It loads the fixture (one Fact with an `oa:Annotation` that has no `prov:wasGeneratedBy`) and asserts `frames[0]['comments'] == [{'content': 'x', 'author': None, 'createdAt': None, 'lastEditedAt': None}]`.
- [ ] **Step 2:** Run → FAIL (`TypeError` in sort).
- [ ] **Step 3:** Sort with `key=lambda c: c['createdAt'] or ''` (ISO strings sort lexically). Pull the triple-repeated `strftime(...)[:-3] + 'Z'` into `to_editor_timestamp(value) -> str | None`.
- [ ] **Step 4:** Run → PASS. Commit `fix(unwrap-api): tolerate comments without timestamps`.

### Task 1.4: Wrap-up rejects malformed frames instead of corrupting neighbours

**Files:** `wrap_up_api/main.py:322-369`, Test: `wrap_up_api/test_helpers.py`

- [ ] **Step 1:** Write the tests:

```python
def test_frame_without_id_is_skipped_not_merged_into_previous():
    data = {
        "frames": [
            {"id": "a", "typeId": "fact", "label": "A"},
            {"typeId": "fact", "label": "B"},
        ]
    }
    g = process_json_data(data, return_as_graph=True)
    labels = set(g.objects(EDITOR.a, RDFS.label))
    assert labels == {Literal("A", datatype=XSD.string)}


def test_unknown_type_id_becomes_plain_fact():
    data = {"frames": [{"id": "a", "typeId": "bogus"}]}
    g = process_json_data(data, return_as_graph=True)
    assert set(g.objects(EDITOR.a, RDF.type)) == {FLINT.Fact}
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** At loop top: `if 'id' not in item or 'typeId' not in item: log.warning(...); continue`. Replace the `getattr(Flint, ...)` fallback with an explicit `FRAME_TYPES = {"act": FLINT.Act, "fact": FLINT.Fact, "other": FLINT.Fact, "claim_duty": FLINT.Duty}` lookup, defaulting to `FLINT.Fact` with a warning. Remove the duplicate imports (lines 31-36). Replace `print` with `logging`.
- [ ] **Step 4:** Run → PASS. Commit `fix(wrap-up-api): skip frames without id/typeId, map unknown types to Fact`.

### Task 1.5: NLP service loads models once

**Files:** `nlp_api/API_NLP/app.py`, Test: `nlp_api/API_NLP/test_app.py` (new)

- [ ] **Step 1:** Write `test_model_loaded_once_per_path`: monkeypatch `AutoModelForTokenClassification.from_pretrained` / `AutoTokenizer.from_pretrained` with counters, call `load_model(path)` twice, assert each counter `== 1`. Write `test_predict_error_returns_json_500`: monkeypatch `label_sequence` to raise, assert status 500 and `response.json == {'error': ...}`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Add `@functools.lru_cache(maxsize=4) def load_model(path) -> tuple[model, tokenizer]`. Return `jsonify(error=str(e)), 500` instead of `make_response(e, 500)`. Log the request at debug level, model key only (not the full legal text). Delete the stray `AVAILABLE_MODELS.keys()` line and the 25-line commented-out `label_sequence`.
- [ ] **Step 4:** Run → PASS. Commit `perf(nlp-api): cache loaded models; return JSON errors`.

---

## Phase 2 — One contract for the editor data model

The editor's task JSON (frames with `typeId` fact/act/claim_duty, `subdivision`, `precondition`, `comments`, `annotations`, `sourceDocs`) is defined only implicitly today, in three places that drift: `gui/src/model/*.js`, `unwrap_api/app.py:transform_json_structure`, and `wrap_up_api/main.py:process_json_data`. RDF namespaces are hard-coded in **five** places: `backend/src/app.js` (twice: lines 154 and 258), `gui/src/model/task.js`, `unwrap_api/app.py:39-45`, `wrap_up_api/main.py:254-260,600-602`.

### Task 2.1: Create `contracts/`

**Files:**
- Create: `contracts/namespaces.json`: `{ "calc": "http://ontology.tno.nl/normengineering/calculemus#", "choppr": …, "co": "http://purl.org/co/", "editor": …, "flint": …, "oa": …, "owl": …, "prov": …, "rdf": …, "rdfs": …, "src": …, "xsd": … }` (the exact set in `backend/src/app.js:154-167`, plus `dc`, `dc1` from unwrap)
- Create: `contracts/editor-task.schema.json`: JSON Schema 2020-12 for `Task` (`type`, `id`, `label`, `description`, `interpretation`, `hasEditor`, `frames[]`, `sourceDocs[]`) with `$defs` `FactFrame`, `ActFrame`, `ClaimDutyFrame`, `Structure` (`frame` | `children` + `operatorToJoinChildren`), `Comment`, `Annotation`, `Snippet`
- Create: `contracts/README.md`: what each file is, who consumes it, and that it's the source of truth
- Test: `contracts/test_schema.py`, which validates every file in `interpretations/*.json` and `wrap_up_api/Tests/*.json` against the schema

- [ ] **Step 1:** Write `test_schema.py`, parametrised over the corpus, asserting `jsonschema.validate(doc, schema)` raises nothing. Run → FAIL (no schema).
- [ ] **Step 2:** Write the schema, starting from the field lists in `unwrap_api/app.py:292-341` (the closest thing to a definition today). Mark `subTypeId` and claim_duty `actorId` as `deprecated: true`.
- [ ] **Step 3:** Run → PASS. Fix the schema, not the corpus, unless a corpus file is clearly broken.
- [ ] **Step 4:** Add a CI job `test_contracts` (python:3.14, `pip install jsonschema pytest`, `pytest contracts`). Commit `feat(contracts): add editor task JSON Schema and shared namespaces`.

---

## Phase 3 — Shared libraries

### Decision: how the two RDF services share code

`unwrap_api` (RDF→JSON) and `wrap_up_api` (JSON→RDF) are the two halves of one mapping. They share namespaces, ID↔IRI rules, frame-type tables, the Triply blank-node convention, and the same dependency set, yet each re-implements them, and they already pin different Flask majors (2.3.3 vs 3.1.3).

**Decided (2026-11-24): merge them into one service `rdf_api/`**, with modules `vocab.py`, `to_rdf.py` (from wrap_up), `from_rdf.py` (from unwrap) and `app.py` (Flask app factory, both routes). It keeps the routes `/process_graph` and `/process_and_save` so nginx and the GUI only change upstream host names. That's one image, one dependency set, and round-trip tests that live next to both halves.

*Rejected:* two services plus an installable `packages/flint-common`. It would need the Docker build context moved to repo root and two requirement files kept aligned, and nothing requires the halves to scale or release independently.

**Sequencing consequence:** Tasks 1.2–1.4 fix bugs in `unwrap_api/app.py` and `wrap_up_api/main.py`, which Task 3.1 then moves. Do them anyway, before 3.1: their tests move into `rdf_api/tests/` with the code and prove the move changed no behaviour. Task 0.2 Step 2 (stop logging the token) stays, because `process_and_send` is only deleted in 3.1.

**Image and version:** the new image is `interpretation-editor-rdf-api`, port 5001. In `versions.json`, replace `unwrap-api` and `wrap-up-api` with `"rdf-api": "1.0.0"`; the `!` in the Task 3.1 commit marks the breaking change. Keep the old ACR repositories until the first `rdf-api` deploy is verified on acceptance, then delete them.

### Task 3.1: `rdf_api` with a shared vocabulary module

**Files:**
- Create: `rdf_api/rdf_api/vocab.py`, `rdf_api/rdf_api/to_rdf.py`, `rdf_api/rdf_api/from_rdf.py`, `rdf_api/rdf_api/app.py`, `rdf_api/pyproject.toml`, `rdf_api/Dockerfile`, `rdf_api/.dockerignore`
- Move: tests and fixtures from both services into `rdf_api/tests/{to_rdf,from_rdf}/`
- Modify: `nginx/default.conf`, `nginx/aca.conf`, `docker-compose.yml`, `.gitlab-ci.yml`, `infra/container.bicep`, `versions.json`
- Delete (after green): `unwrap_api/`, `wrap_up_api/`

**Interfaces (Produces):**
- `vocab.py`: `NS: dict[str, Namespace]` loaded from `contracts/namespaces.json` (copied into the image at build); constants `EDITOR, FLINT, SRC, CALC, OA, CO, CHOPPR, DC, DC1`; `FACT_SUBTYPES: dict[str, URIRef]` (action/object/agent/duty/condition); `id_to_iri(id: str) -> URIRef`; `iri_to_id(node) -> str | None`; `function_shorthand(iri) -> str`; `TRIPLY_GENID_RE`
- `to_rdf.py`: `task_to_dataset(task: dict, use_bnodes=True) -> Dataset`; `task_to_trig(task: dict) -> str`
- `from_rdf.py`: `parse_rdf(text: str) -> Graph`; `graph_to_task(g: Graph) -> dict`
- `app.py`: `create_app(config: dict | None = None) -> Flask` with routes `POST /process_graph`, `POST /process_and_save`, `GET /health` → `{"status": "ok"}`

- [ ] **Step 1:** Copy the existing tests into `rdf_api/tests/`, rewritten against the new function names. Run → FAIL (no module).
- [ ] **Step 2:** Create `vocab.py` and move the code over. Delete `process_and_send`/`send_data_to_triply` from wrap_up (unused by the GUI; the backend owns Triply writes). Run → PASS.
- [ ] **Step 3:** Point nginx `/api/process_graph` and `/api/process_and_save` at `rdf-api:5001`. Update compose, CI and Bicep. Run `docker compose up` and load and save `interpretations/2024-02-05_interpretation_IIT_Utrecht_new_approach.json` in the GUI.
- [ ] **Step 4:** Commit `refactor!: merge unwrap-api and wrap-up-api into rdf-api with shared vocab`.

### Task 3.2: Round-trip and contract tests

**Files:** `rdf_api/tests/test_round_trip.py`

- [ ] **Step 1:** Write `test_round_trip[<fixture>]`, parametrised over `interpretations/*.json` and the JSON fixtures:

```python
def test_round_trip(task):
    back = graph_to_task(parse_rdf(task_to_trig(task)))
    assert normalise(back["frames"]) == normalise(task["frames"])
```

`normalise` sorts frames by `id`, sorts `comments` by `createdAt`, and drops `positionOnScreen` (written but never read back; note it as a known lossy field in `contracts/README.md`).
- [ ] **Step 2:** Add `test_output_matches_schema`: `jsonschema.validate(graph_to_task(...), schema)` for each `.ttl` fixture.
- [ ] **Step 3:** Run. Each failure is a real mapping asymmetry: fix it in `to_rdf`/`from_rdf`, or document it in `normalise` with a comment that says why.
- [ ] **Step 4:** Commit `test(rdf-api): JSON→RDF→JSON round-trip over the interpretation corpus`.

### Task 3.3: Backend: shared Triply client and SPARQL helper

**Files:**
- Create: `backend/src/triply.js`, `backend/src/rdf.js`, `backend/src/routes/{sources,tasks}.js`
- Modify: `backend/src/app.js` (wiring only)
- Test: `backend/test/unit/triply.test.js`, `backend/test/unit/rdf.test.js`

**Interfaces (Produces):**
- `triply.js`: `getDataset(): Promise<Dataset>` (memoised; reads `TRIPLY_ENDPOINT`, `TRIPLY_KEY_R`, plus new env `TRIPLY_ACCOUNT` default `'TNO'` and `TRIPLY_DATASET_NAME` default `'editor'`); `sparqlSelect(query: string): Promise<object>`
- `rdf.js`: `PREFIXES` (imported from `contracts/namespaces.json`); `storeToString(store, format): Promise<string>` (wraps `N3.Writer.end` in a Promise instead of relying on its callback running synchronously)

- [ ] **Step 1:** Tests: `getDataset` called twice → `App.get` called once; `storeToString` resolves Turtle containing `@prefix flint:`; `sparqlSelect` sends `Authorization: Bearer <token>` (superagent mocked).
- [ ] **Step 2:** Run → FAIL. Implement. Replace `body-parser` with `express.json()` and drop the dependency.
- [ ] **Step 3:** Run `npm test` → PASS. Commit `refactor(backend): extract Triply client, SPARQL and RDF helpers`.

### Task 3.4: GUI: one HTTP client, notifications at the edge

**Files:**
- Create: `gui/src/services/http.js`
- Modify: `gui/src/services/ApiServices.js`, and its callers (grep `from 'src/services/ApiServices'`)
- Delete: `gui/src/boot/axios.js` (points at `https://api.example.com`, unused) and its entry in `quasar.config.js` `boot`
- Modify: `gui/package.json`: remove `@triply/triplydb`, `superagent`, `dotenv`, `axios`, and `n3` if no import remains (server-side libraries in the browser bundle; none is imported in `gui/src`)
- Test: `gui/test/unit/services/http.test.js`

Today `ApiServices.js` repeats the same fetch, status-to-message and `alertWidget` block seven times, and returns four different shapes: `{body, statusCode}`, a raw value, `undefined` on error, and `null` on error.

**Interfaces (Produces):**
- `class ApiError extends Error { status: number; body: unknown }`
- `request(path: string, { method = 'GET', json, text, contentType, responseType = 'json' }): Promise<any>`: throws `ApiError` on `!response.ok` or network failure, message from `body.message ?? body.error ?? statusText`
- `ApiServices` functions return data or throw `ApiError`, and never call `alertWidget`. Callers (pages and stores) own the user-facing message.

- [ ] **Step 1:** Tests with `vi.stubGlobal('fetch', …)`: 500 with `{message:'x'}` → rejects `ApiError` `{status:500, message:'x'}`; network `TypeError` → `ApiError` `{status:0}`; `responseType:'text'` → resolves string.
- [ ] **Step 2:** Run `npm test` → FAIL. Implement `http.js`, then rewrite each `ApiServices` function as a 2-5 line call to `request`. Move the `alertWidget` calls to the callers.
- [ ] **Step 3:** Run `npm test && npm run lint` → PASS. Manually load and save a task in `quasar dev`.
- [ ] **Step 4:** Commit `refactor(gui): single HTTP client with typed errors; drop unused server libs`.

### Task 3.5: Document the API surface

**Files:** `contracts/openapi.yaml` (one spec for everything behind nginx `/api/`), `nginx/default.conf`

- [ ] **Step 1:** Write OpenAPI 3.1 for the eight GUI routes, request/response bodies `$ref`-ing `editor-task.schema.json`. Mark `POST /api/getTasksFromTriply` with a note that a later rename to `GET /api/tasks` is planned (it's a read sent as POST).
- [ ] **Step 2:** Add `GET /health` to backend and nlp_api. Use them as Container App liveness probes in `infra/container.bicep`.
- [ ] **Step 3:** Remove the dead `location /api/test` block from nginx.
- [ ] **Step 4:** Commit `docs(contracts): OpenAPI spec for the editor API; add health endpoints`.

---

## Phase 4 — Quality gates that keep it this way

### Task 4.1: Linters in every package, enforced in CI

- [ ] Python: root `ruff.toml` (`target-version = "py314"`, `select = ["E","F","I","B","UP"]`) and `ruff format`. Fix or `noqa` the initial findings in one commit.
- [ ] Backend: add `"lint": "eslint src test"` and an `eslint.config.js` mirroring gui's (eslint and prettier are already devDependencies but there is no `lint` script).
- [ ] CI: one `lint` job per language in stage `test`. Commit `ci: lint Python and JS on every pipeline`.

### Task 4.2: De-duplicate `.gitlab-ci.yml`

- [ ] Replace the six near-identical `build_*` jobs with a hidden `.build_image` template (vars `SERVICE`, `CONTEXT`) and `extends`, and the four `test_*` Python/Node jobs with `.test_python` / `.test_node`. Drop `services: docker:dind` from test jobs (unused). Move `only:` to `rules:`.
- [ ] Add `needs:` so each build waits only on its own tests.
- [ ] Verify with `glab ci lint` (or the GitLab CI editor). Expected: valid, same job set minus the merged RDF services.

### Task 4.3: Production-grade images

- [ ] Add `.dockerignore` to every service (`venv`, `__pycache__`, `.pytest_cache`, `node_modules`, `models`, `Tests (manual)`, `*.ipynb`). Today `nlp_api`'s `COPY . /app` copies its venv and models into the image.
- [ ] Python images: `python:3.14-slim`, non-root user, `gunicorn -w 2 -b 0.0.0.0:$PORT 'rdf_api.app:create_app()'` instead of `flask run` / `python app.py`. Delete the dead `FROM alpine` stage in `nlp_api/API_NLP/Dockerfile`.
- [ ] Node images: `npm ci --omit=dev`. Pick one lockfile in gui (`package-lock.json` and `yarn.lock` are both committed; CI uses npm, so delete `yarn.lock`).

### Task 4.4: Repo hygiene

- [ ] Delete `bla.js`, `gui/quasar.config.js.temporary.compiled.*.mjs`, tracked `wrap_up_api/Tests/.ipynb_checkpoints/`.
- [ ] Move `create-apps.sh` into `scripts/` with `set -euo pipefail` and the subscription ID read from env.
- [ ] Rename `wrap_up_api/Tests (manual)` → `tests/manual` (the space breaks unquoted shell globs). After Task 3.1 it lives under `rdf_api/`.

---

## Later (not scheduled; revisit after Phase 3)

- GUI store `gui/src/stores/regel.js` (406 lines) and the largest components (`TreeviewBooleanConstruct.vue`, `AnnotatedRecommendations.vue`, 390 lines each) are split candidates. Do it when touching them for a feature, not as a standalone refactor.
- Generate GUI model JSDoc types from `editor-task.schema.json` (e.g. `json-schema-to-typescript` → `.d.ts` consumed via `// @ts-check`).
- Unify versioning: `versions.json` plus per-service `VERSION` files plus `package.json`/`pyproject.toml` versions is four sources of truth. `scripts/bump-version.mjs` could write all of them from `versions.json`.

## Suggested order and size

| Phase | Tasks | Size | Blocks |
|---|---|---|---|
| 0 Security | 0.1–0.3 | ½ day | everything (do first) |
| 1 Bugs | 1.1–1.5 | 1–2 days | none; tasks are independent |
| 2 Contract | 2.1 | 1 day | 3.2, 3.5 |
| 3 Shared libs | 3.1–3.5 | 3–4 days | 3.2 needs 3.1; 3.3/3.4 independent |
| 4 Gates | 4.1–4.4 | 1–2 days | 4.2/4.3 easier after 3.1 |
