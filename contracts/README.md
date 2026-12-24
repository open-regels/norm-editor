# contracts

Single source of truth for the data shared between the editor's components.
Code in each language asserts equality with these files (tests), so change them
here first.

| File | What it is | Consumers |
|------|------------|-----------|
| `editor-task.schema.json` | JSON Schema (draft 2020-12) for the editor's task JSON: `Task`, frames (`fact`, `act`, `claim_duty`), `Structure` (boolean constructs), comments, annotations, snippets and source documents. A bare array of frames is also accepted. | `gui/src/model`, `rdf_api` (`from_rdf`: RDF to JSON, `to_rdf`: JSON to RDF) |
| `namespaces.json` | Flat map of RDF prefix to namespace IRI. | `backend`, `rdf_api` (`rdf_api/vocab.py`, checked by `rdf_api/tests/test_vocab.py`) |
| `legacy-corpus.json` | The `interpretations/` files in the pre-`typeId` format, excluded from the corpus. | `test_schema.py`, `rdf_api/tests/test_round_trip.py` |
| `test_schema.py` | Validates the schema against every `interpretations/*.json` and `rdf_api/tests/to_rdf/fixtures/*.json` file, and checks `namespaces.json`. | `ci.yml`, job `contracts` |
| `openapi.yaml` | OpenAPI spec of the routes that the browser reaches under `/api/`. | `test_openapi.py` |
| `test_openapi.py` | Checks that the spec is valid and has the eight routes the GUI uses. | `ci.yml`, job `contracts` |

The corpus is the compatibility contract: the schema is deliberately lenient
(frames allow additional properties, only `id` and `typeId` are required) so
old files keep validating. `subTypeId` and claim-duty `actorId` are deprecated.
Four 2023 files in `interpretations/` use a pre-`typeId` format and are excluded
(listed in `legacy-corpus.json`).

## Known lossy fields

`rdf_api/tests/test_round_trip.py` sends the corpus JSON → RDF → JSON. These
differences are expected; its `normalise` evens them out before comparing.

Lost in the RDF:

- `annotations[].positionOnScreen`: written as `editor:hasPositionOnScreen`, never read back.
- `isNegated` on a boolean construct: not written. Only the operator `"not"` carries negation into the RDF.
- A fact `subdivision` that is a single frame reference (`{"frame": …}`, no children): not written.
- Snippet `documentId` / `sentenceId` without a `sentenceIri`: not written. The source link is built from `sentenceIri` only.
- `operatorToJoinChildren` and `children` on a leaf (a node with `frame`): not written, since there is nothing to join.
- Order of comments, annotations, `creates` and `terminates`: RDF has no order. from_rdf sorts comments by `createdAt`, untimed ones first.
- Grouping of snippets into annotations: each text fragment comes back as its own annotation.
- `isComplex`: not written. from_rdf derives it from the operands (the editor defaults it to `true`).
- `sourceDocs` entries that are references without an embedded `jsonLd` (for example `{id, checkedSentenceIds}` in the 2024 interpretations) are skipped on save, so they do not come back on load. This is pre-existing behaviour.

The round-trip test compares `frames` only; other top-level fields of the task are not checked.

Changed shape on the way back:

- A string comment comes back as a comment object with only `content`.
- Embedded frame objects in `creates` / `terminates` come back as ids.
- The deprecated `subTypeId` comes back derived from `subTypeIds` (last match in a fixed order).
- A frame named by an act's or claim-duty's `actorId`, `recipientId`, `holderId`, `claimantId`, `actionId`, `objectId` or `dutyId` comes back with the matching subtype, because to_rdf types it with that Flint class.
- A claim-duty's deprecated `actorId` comes back as `claimantId`, with `actorId` as an alias.
- Absent fields come back with from_rdf's default (`null`, `""` or `[]`).

`positionOnScreen` is stored on the frame, not on the annotation, so it cannot
be read back onto the right annotation. Keeping `isNegated`, a single-reference
subdivision, a snippet's source without `sentenceIri`, or `isComplex` would
need new triples. That would change the golden files in
`rdf_api/tests/to_rdf/fixtures/expected/`, so these are documented here and not
fixed.

Run the tests, from the repository root (on Windows, see "Dependencies and
tests" in `rdf_api/README.md`):

```sh
python3.14 -m venv .venv && .venv/bin/pip install -r contracts/requirements.txt
.venv/bin/python -m pytest contracts
```
