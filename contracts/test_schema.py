"""Validate the editor-task JSON Schema and namespaces against the corpus."""

import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

HERE = Path(__file__).parent
ROOT = HERE.parent

SCHEMA_PATH = HERE / "editor-task.schema.json"
NAMESPACES_PATH = HERE / "namespaces.json"

# Pre-2024 exports: bare lists of items with `type` (not `typeId`),
# `annotation` (singular) and `booleanConstruct`. This format predates the
# current editor and is not supported by any service, so it is not part of the
# contract. The list is shared with rdf_api's round-trip test.
LEGACY_CORPUS = set(
    json.loads((HERE / "legacy-corpus.json").read_text(encoding="utf-8"))
)

CORPUS = sorted(
    p
    for pattern in ("interpretations/*.json", "rdf_api/tests/to_rdf/fixtures/*.json")
    for p in ROOT.glob(pattern)
    if p.name not in LEGACY_CORPUS
)

EXPECTED_PREFIXES = {
    "calc",
    "choppr",
    "co",
    "editor",
    "flint",
    "oa",
    "owl",
    "prov",
    "rdf",
    "rdfs",
    "src",
    "xsd",
    "dc",
    "dc1",
}


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def schema():
    return load(SCHEMA_PATH)


def test_schema_is_valid_draft_2020_12(schema):
    Draft202012Validator.check_schema(schema)


def test_corpus_is_not_empty():
    assert len(CORPUS) >= 20


@pytest.mark.parametrize("path", CORPUS, ids=[p.name for p in CORPUS])
def test_corpus_file_validates(schema, path):
    Draft202012Validator(schema).validate(load(path))


def test_schema_rejects_frame_without_type_id(schema):
    assert not Draft202012Validator(schema).is_valid({"frames": [{"id": "x"}]})


def test_schema_rejects_unknown_type_id(schema):
    assert not Draft202012Validator(schema).is_valid(
        {"frames": [{"id": "x", "typeId": "nope"}]}
    )


def test_schema_rejects_task_without_frames_or_source_docs(schema):
    assert not Draft202012Validator(schema).is_valid({"type": "Task"})


def test_namespaces_have_exactly_the_expected_prefixes():
    assert set(load(NAMESPACES_PATH)) == EXPECTED_PREFIXES


def test_namespace_iris_end_in_hash_or_slash():
    for prefix, iri in load(NAMESPACES_PATH).items():
        assert iri.endswith(("#", "/")), prefix


@pytest.mark.parametrize(
    "comment",
    [
        {"content": "x", "author": None, "createdAt": None, "lastEditedAt": None},
        {"content": None, "author": None, "createdAt": None, "lastEditedAt": None},
    ],
    ids=["no-author-or-timestamps", "no-content"],
)
def test_comment_with_null_fields_emitted_by_unwrap_validates(schema, comment):
    task = {"frames": [{"id": "f1", "typeId": "fact", "comments": [comment]}]}
    Draft202012Validator(schema).validate(task)
