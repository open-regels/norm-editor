"""Unit tests for the pure helper functions in app.py (RDF -> editor JSON)."""

from rdflib import Graph, URIRef, BNode, Namespace, RDF

from app import (
    convert_to_bnode,
    data_to_graph,
    get_frame_id,
    get_function_shorthand,
    reintroduce_bnodes,
    transform_json_structure,
)

EDITOR = "http://ontology.tno.nl/normengineering/editor#"
FLINT = "http://ontology.tno.nl/normengineering/flint#"


class TestGetFrameId:
    def test_strips_the_editor_namespace(self):
        assert get_frame_id(URIRef(EDITOR + "abc")) == "abc"

    def test_returns_none_for_a_blank_node(self):
        assert get_frame_id(BNode("x1")) is None

    def test_returns_the_full_iri_for_a_foreign_namespace(self):
        iri = URIRef("http://other.example/y")
        assert get_frame_id(iri) == iri


class TestGetFunctionShorthand:
    def test_strips_the_flint_namespace(self):
        assert get_function_shorthand(None, URIRef(FLINT + "and")) == "and"

    def test_returns_the_full_iri_for_a_foreign_namespace(self):
        iri = URIRef("http://other.example/z")
        assert get_function_shorthand(None, iri) == iri


class TestDataToGraph:
    def test_parses_turtle(self):
        g = data_to_graph('<http://s> <http://p> "v" .')
        assert len(g) == 1

    def test_rewrites_triply_genid_nodes_into_blank_nodes(self):
        # Triply names blank nodes with .well-known/genid IRIs; data_to_graph
        # rewrites them back to blank nodes before parsing.
        g = data_to_graph('<http://x/.well-known/genid/abcd123> <http://p> "v" .')
        subjects = list(g.subjects())
        assert len(subjects) == 1
        assert isinstance(subjects[0], BNode)

    def test_falls_back_to_trig_for_named_graphs(self):
        # A TriG graph block is invalid Turtle, so the Turtle parse fails and the
        # function retries as TriG, merging all contexts into one graph.
        g = data_to_graph("<urn:g> { <urn:s> <urn:p> <urn:o> . }")
        assert (URIRef("urn:s"), URIRef("urn:p"), URIRef("urn:o")) in g


class TestReintroduceBnodes:
    def test_converts_genid_named_nodes_back_to_blank_nodes(self):
        g = Graph()
        named = URIRef("http://x/.well-known/genid/abc")
        g.add((named, URIRef("http://p"), URIRef("http://o")))
        reintroduce_bnodes(g)
        subjects = list(g.subjects())
        assert len(subjects) == 1
        assert isinstance(subjects[0], BNode)

    def test_convert_to_bnode_rewrites_both_subject_and_object_positions(self):
        g = Graph()
        target = URIRef("http://x/.well-known/genid/abc")
        g.add((target, URIRef("http://p"), URIRef("http://o")))  # target as subject
        g.add((URIRef("http://s"), URIRef("http://q"), target))  # target as object
        convert_to_bnode(g, target)
        assert target not in list(g.subjects())
        assert target not in list(g.objects())
        assert len(g) == 2  # both triples preserved, just rebound


class TestTransformJsonStructure:
    def test_fact_item_gets_the_full_fact_field_set_with_defaults(self):
        out = transform_json_structure([{"typeId": "fact", "id": "f1", "label": "L", "fact": "F"}])
        assert len(out) == 1
        item = out[0]
        assert item["typeId"] == "fact"
        assert item["id"] == "f1"
        # defaults are filled in for missing fields
        assert item["isComplex"] is True
        assert item["subdivision"] == {"children": [], "operatorToJoinChildren": None}
        assert item["subTypeIds"] == []

    def test_act_item_carries_relation_ids_and_precondition_default(self):
        out = transform_json_structure([{"typeId": "act", "id": "a1", "actionId": "act-x"}])
        item = out[0]
        assert item["typeId"] == "act"
        assert item["actionId"] == "act-x"
        assert item["precondition"] == {"children": [], "operatorToJoinChildren": None}
        assert item["creates"] == []

    def test_claim_duty_mirrors_claimant_into_the_legacy_actor_field(self):
        out = transform_json_structure(
            [{"typeId": "claim_duty", "id": "c1", "claimantId": "cl-1"}]
        )
        item = out[0]
        assert item["typeId"] == "claim_duty"
        # actorId is kept as a backwards-compatible alias of claimantId
        assert item["actorId"] == "cl-1"
        assert item["claimantId"] == "cl-1"
