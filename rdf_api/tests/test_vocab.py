"""The shared vocabulary must match contracts/namespaces.json exactly."""

import json
from pathlib import Path

from rdflib import BNode, URIRef

from rdf_api import vocab

NAMESPACES_JSON = Path(__file__).resolve().parents[2] / "contracts" / "namespaces.json"


def test_namespaces_match_the_contract():
    contract = json.loads(NAMESPACES_JSON.read_text(encoding="utf-8"))
    assert {prefix: str(ns) for prefix, ns in vocab.NS.items()} == contract


def test_constants_are_the_contract_namespaces():
    assert vocab.EDITOR == vocab.NS["editor"]
    assert vocab.FLINT == vocab.NS["flint"]
    assert vocab.SRC == vocab.NS["src"]
    assert vocab.CALC == vocab.NS["calc"]
    assert vocab.OA == vocab.NS["oa"]
    assert vocab.CO == vocab.NS["co"]
    assert vocab.CHOPPR == vocab.NS["choppr"]
    assert vocab.DC == vocab.NS["dc"]
    assert vocab.DC1 == vocab.NS["dc1"]


def test_fact_subtypes_map_editor_ids_to_flint_classes():
    assert vocab.FACT_SUBTYPES == {
        "action": vocab.FLINT.Action,
        "object": vocab.FLINT.Object,
        "agent": vocab.FLINT.Agent,
        "duty": vocab.FLINT.Duty,
        "condition": vocab.FLINT.BooleanFact,
    }


def test_id_to_iri_defaults_to_the_editor_namespace():
    assert vocab.id_to_iri("abc") == URIRef(vocab.EDITOR + "abc")


def test_id_and_iri_round_trip_through_the_editor_namespace():
    assert vocab.iri_to_id(vocab.id_to_iri("abc")) == "abc"
    assert vocab.iri_to_id(BNode()) is None


def test_triply_genid_re_captures_the_blank_node_label():
    match = vocab.TRIPLY_GENID_RE.search(
        "<https://x.example/.well-known/genid/ab12> <p> <o> ."
    )
    assert match.group(1) == "ab12"
