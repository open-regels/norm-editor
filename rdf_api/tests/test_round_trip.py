"""JSON -> RDF -> JSON round trip over the interpretation corpus, and the
editor-task JSON Schema check on from_rdf's output.

A field that does not survive the round trip is either a mapping bug (fix it in
to_rdf / from_rdf) or a known lossy field, normalised away in `normalise` and
listed under "Known lossy fields" in contracts/README.md.
"""

import json
from collections import defaultdict
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from rdf_api.from_rdf import graph_to_task, parse_rdf
from rdf_api.to_rdf import task_to_trig
from rdf_api.vocab import FACT_SUBTYPES

TESTS = Path(__file__).parent
ROOT = TESTS.parents[1]
CONTRACTS = ROOT / "contracts"

LEGACY_CORPUS = set(
    json.loads((CONTRACTS / "legacy-corpus.json").read_text(encoding="utf-8"))
)

CORPUS = sorted(
    p
    for pattern in ("interpretations/*.json", "rdf_api/tests/to_rdf/fixtures/*.json")
    for p in ROOT.glob(pattern)
    if p.name not in LEGACY_CORPUS
)
TTL_FIXTURES = sorted(
    p
    for pattern in ("from_rdf/fixtures/*.ttl", "to_rdf/fixtures/expected/*.ttl")
    for p in TESTS.glob(pattern)
)


def load_task(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    # Older fixtures are a bare list of frames
    return {"frames": data} if isinstance(data, list) else data


def round_trip(task):
    return graph_to_task(parse_rdf(task_to_trig(task)))


EMPTY = (None, "", [])

# to_rdf types the frame an act or claim-duty points at with the role's Flint
# class (actorId -> flint:Agent, ...), and from_rdf reads that back as a subtype
ROLE_SUBTYPES = {
    "actorId": "agent",
    "recipientId": "agent",
    "holderId": "agent",
    "claimantId": "agent",
    "actionId": "action",
    "objectId": "object",
    "dutyId": "duty",
}


def as_comment(comment):
    # Legacy string comment: to_rdf writes it as a comment with only content
    if isinstance(comment, str):
        comment = {"content": comment}
    return {
        k: comment.get(k) for k in ("content", "author", "createdAt", "lastEditedAt")
    }


def as_snippet(snippet):
    snippet = dict(snippet)
    # to_rdf links a snippet to its source only through sentenceIri; without it,
    # documentId and sentenceId are not written (a new RDF shape would change the golden files)
    if "sentenceIri" not in snippet:
        snippet.pop("documentId", None)
        snippet.pop("sentenceId", None)
    return snippet


def as_structure(node):
    """A boolean construct as the RDF can carry it; None when it is empty."""
    # isNegated is not written by to_rdf, only operator "not" is (writing it would change the golden files)
    if node.get("frame") and not node.get("children"):
        # A leaf: its children and operator are meaningless, to_rdf writes only the reference
        return {"frame": node["frame"]}
    children = [as_structure(c) for c in node.get("children", [])]
    if not children:
        return None
    return {
        "children": children,
        "operatorToJoinChildren": node.get("operatorToJoinChildren"),
    }


def normalise(frames):
    implied = defaultdict(set)
    for frame in frames:
        for key, subtype in ROLE_SUBTYPES.items():
            if frame.get(key):
                implied[frame[key]].add(subtype)

    out = []
    for frame in sorted(frames, key=lambda f: f["id"]):
        frame = dict(frame)
        # The order of comments is not in the RDF; content breaks createdAt ties
        frame["comments"] = sorted(
            (as_comment(c) for c in frame.get("comments", [])),
            key=lambda c: (c["createdAt"] or "", c["content"] or ""),
        )
        # Rebuilding the annotation drops positionOnScreen (written, never read back).
        # from_rdf emits one annotation per text fragment, and the RDF keeps no order of them
        frame["annotations"] = sorted(
            (
                {"snippets": [as_snippet(s)]}
                for a in frame.get("annotations", [])
                for s in a.get("snippets", [])
            ),
            key=lambda a: json.dumps(a, sort_keys=True),
        )
        # The editor defaults isComplex to true; from_rdf derives it from the operands
        frame.pop("isComplex", None)

        if frame["typeId"] == "fact":
            # subTypeId is the deprecated single form of subTypeIds; from_rdf derives it from them
            declared = set(frame.pop("subTypeIds", None) or []) | {
                frame.pop("subTypeId", None)
            }
            frame["subTypeIds"] = sorted(
                (declared | implied[frame["id"]]) & set(FACT_SUBTYPES)
            )
            subdivision = frame.get("subdivision") or {}
            # to_rdf writes nothing for a subdivision that is a single frame reference
            if subdivision.get("frame") and not subdivision.get("children"):
                subdivision = {}
            frame["subdivision"] = as_structure(subdivision)
        if frame["typeId"] == "act":
            frame["precondition"] = as_structure(frame.get("precondition") or {})
            for key in ("creates", "terminates"):
                # to_rdf also accepts embedded frames (legacy); the RDF keeps no order
                frame[key] = sorted(
                    e["id"] if isinstance(e, dict) else e for e in frame.get(key, [])
                )
        if frame["typeId"] == "claim_duty":
            # A claim-duty's actorId is the deprecated alias of claimantId; from_rdf emits both
            claimant = frame.pop("actorId", None)
            frame["claimantId"] = frame.get("claimantId") or claimant

        # from_rdf fills every field it knows with a null, "" or [] default; absent means the same
        out.append({k: v for k, v in frame.items() if v not in EMPTY})
    return out


@pytest.fixture(scope="module")
def validator():
    schema = json.loads(
        (CONTRACTS / "editor-task.schema.json").read_text(encoding="utf-8")
    )
    return Draft202012Validator(schema)


def test_corpus_is_not_empty():
    assert len(CORPUS) >= 20


@pytest.mark.parametrize("path", CORPUS, ids=[p.name for p in CORPUS])
def test_round_trip(path):
    task = load_task(path)
    back = round_trip(task)
    assert normalise(back["frames"]) == normalise(task["frames"])


@pytest.mark.parametrize(
    "path", TTL_FIXTURES, ids=[str(p.relative_to(TESTS)) for p in TTL_FIXTURES]
)
def test_output_matches_schema(validator, path):
    validator.validate(graph_to_task(parse_rdf(path.read_text(encoding="utf-8"))))


@pytest.mark.parametrize("path", CORPUS, ids=[p.name for p in CORPUS])
def test_round_trip_output_matches_schema(validator, path):
    validator.validate(round_trip(load_task(path)))
