"""Unit tests for the pure helper functions in rdf_api.from_rdf (RDF -> editor JSON)."""

import json
from pathlib import Path

from rdflib import BNode, Graph, URIRef

from rdf_api.from_rdf import (
    convert_to_bnode,
    graph_to_task,
    parse_rdf,
    reintroduce_bnodes,
    to_editor_timestamp,
    transform_json_structure,
)
from rdf_api.to_rdf import task_to_trig
from rdf_api.vocab import function_shorthand, iri_to_id

TO_RDF_FIXTURES = Path(__file__).parents[1] / "to_rdf" / "fixtures"

EDITOR = "http://ontology.tno.nl/normengineering/editor#"
FLINT = "http://ontology.tno.nl/normengineering/flint#"
SRC = "http://ontology.tno.nl/normengineering/source#"


class TestIriToId:
    def test_strips_the_editor_namespace(self):
        assert iri_to_id(URIRef(EDITOR + "abc")) == "abc"

    def test_returns_none_for_a_blank_node(self):
        assert iri_to_id(BNode("x1")) is None

    def test_returns_the_full_iri_for_a_foreign_namespace(self):
        iri = URIRef("http://other.example/y")
        assert iri_to_id(iri) == iri


class TestFunctionShorthand:
    def test_strips_the_flint_namespace(self):
        assert function_shorthand(URIRef(FLINT + "and")) == "and"

    def test_returns_the_full_iri_for_a_foreign_namespace(self):
        iri = URIRef("http://other.example/z")
        assert function_shorthand(iri) == iri


class TestParseRdf:
    def test_parses_turtle(self):
        g = parse_rdf('<http://s> <http://p> "v" .')
        assert len(g) == 1

    def test_rewrites_triply_genid_nodes_into_blank_nodes(self):
        # Triply names blank nodes with .well-known/genid IRIs; parse_rdf
        # rewrites them back to blank nodes before parsing.
        g = parse_rdf('<http://x/.well-known/genid/abcd123> <http://p> "v" .')
        subjects = list(g.subjects())
        assert len(subjects) == 1
        assert isinstance(subjects[0], BNode)

    def test_falls_back_to_trig_for_named_graphs(self):
        # A TriG graph block is invalid Turtle, so the Turtle parse fails and the
        # function retries as TriG, merging all contexts into one graph.
        g = parse_rdf("<urn:g> { <urn:s> <urn:p> <urn:o> . }")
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
        out = transform_json_structure(
            [{"typeId": "fact", "id": "f1", "label": "L", "fact": "F"}]
        )
        assert len(out) == 1
        item = out[0]
        assert item["typeId"] == "fact"
        assert item["id"] == "f1"
        # defaults are filled in for missing fields
        assert item["isComplex"] is True
        assert item["subdivision"] == {"children": [], "operatorToJoinChildren": None}
        assert item["subTypeIds"] == []

    def test_act_item_carries_relation_ids_and_precondition_default(self):
        out = transform_json_structure(
            [{"typeId": "act", "id": "a1", "actionId": "act-x"}]
        )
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


class TestToEditorTimestamp:
    def test_formats_with_millisecond_precision_and_z_suffix(self):
        assert (
            to_editor_timestamp("2023-12-08T14:03:51.274990+00:00")
            == "2023-12-08T14:03:51.274Z"
        )

    def test_returns_none_for_none(self):
        assert to_editor_timestamp(None) is None


class TestComments:
    def test_comment_without_activity_time_is_kept(self):
        graph = Graph().parse(
            Path(__file__).parent / "fixtures" / "comment_no_timestamp.ttl",
            format="turtle",
        )
        frames = graph_to_task(graph)["frames"]
        assert frames[0]["comments"] == [
            {"content": "x", "author": None, "createdAt": None, "lastEditedAt": None}
        ]

    def test_untimed_comment_sorts_first_then_chronologically(self):
        comments = [
            {
                "content": "late",
                "author": "A",
                "createdAt": "2024-10-22T12:00:00.000Z",
                "lastEditedAt": None,
            },
            {
                "content": "untimed",
                "author": None,
                "createdAt": None,
                "lastEditedAt": None,
            },
            {
                "content": "early",
                "author": "A",
                "createdAt": "2024-10-22T11:00:00.000Z",
                "lastEditedAt": None,
            },
        ]
        task = {"frames": [{"id": "f1", "typeId": "fact", "comments": comments}]}
        frames = graph_to_task(parse_rdf(task_to_trig(task)))["frames"]
        assert [c["content"] for c in frames[0]["comments"]] == [
            "untimed",
            "early",
            "late",
        ]
        assert frames[0]["comments"][0]["createdAt"] is None

    def test_edited_comment_takes_created_from_the_original_and_edited_from_the_edit(
        self,
    ):
        task = json.loads(
            (TO_RDF_FIXTURES / "comment_edited.json").read_text(encoding="utf-8")
        )
        frames = graph_to_task(parse_rdf(task_to_trig(task)))["frames"]
        assert frames[0]["comments"] == [
            {
                "content": "This is an edited comment message.",
                "author": "Guest",
                "createdAt": "2024-10-22T11:56:21.803Z",
                "lastEditedAt": "2024-10-22T11:56:34.733Z",
            }
        ]


class TestAnnotations:
    def test_text_fragment_without_source_element_keeps_range_and_text(self):
        # to_rdf writes no src:isFragmentOf for a snippet without documentId/sentenceIri
        task = {
            "frames": [
                {
                    "id": "f1",
                    "typeId": "fact",
                    "annotations": [
                        {"snippets": [{"characterRange": [0, 4], "text": "abcd"}]}
                    ],
                }
            ]
        }
        frames = graph_to_task(parse_rdf(task_to_trig(task)))["frames"]
        assert frames[0]["annotations"] == [
            {"snippets": [{"characterRange": [0, 4], "text": "abcd"}]}
        ]

    def test_text_fragment_of_a_source_element_gets_document_and_sentence_back(self):
        snippet = {
            "documentId": "http://choppr.app/documents/e5ac55cb/",
            "sentenceIri": "Document/BWBR0005537/00jf_sentence",
            "sentenceId": "00jf",
            "characterRange": [0, 4],
            "text": "abcd",
        }
        task = {
            "frames": [
                {"id": "f1", "typeId": "fact", "annotations": [{"snippets": [snippet]}]}
            ]
        }
        frames = graph_to_task(parse_rdf(task_to_trig(task)))["frames"]
        assert frames[0]["annotations"] == [{"snippets": [snippet]}]

    def test_text_fragment_names_its_document_as_the_source_does(self):
        # The editor finds the source of a fragment by comparing documentId with the
        # @base of the source; a difference of one slash makes the task unloadable
        source = "http://choppr.app/decompositions/60b1e93f"
        graph = parse_rdf(
            f"""
            @prefix flint: <{FLINT}> .
            @prefix src: <{SRC}> .
            @prefix editor: <http://ontology.tno.nl/normengineering/editor#> .
            <{source}> a src:Source ; src:generatedBy <{source}/DecompositionEvent> .
            <{source}/DecompositionEvent> a src:DecompositionEvent ;
                src:generates <{source}> .
            editor:fact-f1 a flint:Fact ; flint:hasTextFragment editor:fragment-1 .
            editor:fragment-1 src:hasContent "abcd" ;
                src:isFragmentOf <{source}/Document/BWBR0005537/00jf_sentence> ;
                src:hasCharacterRange [ src:startsAtIndex 0 ; src:endsAtIndex 4 ] .
            """
        )
        task = graph_to_task(graph)
        base = task["sourceDocs"][0]["jsonLd"]["@context"]["@base"]
        [snippet] = task["frames"][0]["annotations"][0]["snippets"]
        assert snippet["documentId"] == base == f"{source}/"
