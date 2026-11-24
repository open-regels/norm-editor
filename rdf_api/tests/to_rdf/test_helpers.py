"""Unit tests for the pure helper functions behind rdf_api.to_rdf.

These cover the IRI utilities and id generator, which have no external
dependencies. The end-to-end JSON->Flint RDF conversion is exercised separately
by the golden-file tests in test_wrap_up.py.
"""

import re

from rdflib import PROV, RDF, RDFS, XSD, Graph, Literal, Namespace, URIRef

from rdf_api.to_rdf import generate_unique_uri, task_to_dataset
from rdf_api.vocab import id_to_iri, is_iri

EDITOR = Namespace("http://ontology.tno.nl/normengineering/editor#")
FLINT = Namespace("http://ontology.tno.nl/normengineering/flint#")
OA = Namespace("http://www.w3.org/ns/oa#")


def _all_triples(dataset):
    """Union of every named graph; Dataset.objects() alone reads only the default graph."""
    g = Graph()
    for s, p, o, _ in dataset.quads((None, None, None, None)):
        g.add((s, p, o))
    return g


class TestIsIri:
    def test_accepts_absolute_iris(self):
        assert is_iri("http://example.org/foo")
        assert is_iri("https://a.b/c#d")
        assert is_iri("urn:isbn:12345")
        assert is_iri("foo:bar")  # any scheme counts

    def test_rejects_strings_without_a_scheme_or_with_spaces(self):
        assert not is_iri("abc")  # no scheme
        assert not is_iri("has space")
        assert not is_iri("")
        assert not is_iri("http://ex.org/with space")

    def test_does_not_raise_on_non_string_input(self):
        # is_iri wraps its argument in str() and swallows parse errors
        assert is_iri(123) is False
        assert is_iri(None) is False


class TestIdToIri:
    def test_passes_an_existing_iri_through_unchanged(self):
        result = id_to_iri("http://example.org/x", "http://ns/")
        assert result == URIRef("http://example.org/x")

    def test_prefixes_a_plain_id_with_the_namespace(self):
        result = id_to_iri("myid", "http://ns/")
        assert result == URIRef("http://ns/myid")

    def test_always_returns_a_uriref(self):
        assert isinstance(id_to_iri("myid", "http://ns/"), URIRef)
        assert isinstance(id_to_iri("http://example.org/x", "http://ns/"), URIRef)


class TestIdGenerators:
    def test_unique_uri_is_a_uuid_followed_by_a_timestamp_only(self):
        uri = generate_unique_uri()
        # uuid4 (36 chars incl. hyphens) directly followed by a 20-digit timestamp
        assert re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\d{20}", uri)

    def test_unique_uri_contains_no_whitespace_or_punctuation_after_the_uuid(self):
        # the docstring promises "no spaces, punctuation, and special characters"
        uri = generate_unique_uri()
        timestamp_part = uri[36:]  # everything after the uuid
        assert timestamp_part.isdigit()

    def test_unique_uris_are_unique(self):
        assert generate_unique_uri() != generate_unique_uri()


class TestMalformedFrames:
    def test_frame_without_id_is_skipped_not_merged_into_previous(self):
        data = {
            "frames": [
                {"id": "a", "typeId": "fact", "label": "A"},
                {"typeId": "fact", "label": "B"},
            ]
        }
        g = _all_triples(task_to_dataset(data))
        assert set(g.objects(EDITOR.a, RDFS.label)) == {
            Literal("A", datatype=XSD.string)
        }

    def test_skip_warning_names_the_frame_keys_not_its_content(self, caplog):
        data = {"frames": [{"typeId": "fact", "label": "do-not-log-this"}]}
        with caplog.at_level("WARNING", logger="rdf_api.to_rdf"):
            task_to_dataset(data)
        skipped = [
            r.getMessage() for r in caplog.records if "Skipping frame" in r.getMessage()
        ]
        assert len(skipped) == 1
        assert "label" in skipped[0] and "typeId" in skipped[0]
        assert "do-not-log-this" not in skipped[0]

    def test_unknown_type_id_becomes_plain_fact(self):
        data = {"frames": [{"id": "a", "typeId": "bogus"}]}
        g = _all_triples(task_to_dataset(data))
        assert set(g.objects(EDITOR.a, RDF.type)) == {FLINT.Fact}


class TestComments:
    def test_string_comment_becomes_a_comment_with_only_content(self):
        # Legacy form allowed by the schema's Comment oneOf: a bare string
        data = {"frames": [{"id": "f1", "typeId": "fact", "comments": ["hello"]}]}
        g = _all_triples(task_to_dataset(data))
        comments = list(g.subjects(OA.hasTarget, EDITOR.f1))
        assert len(comments) == 1
        assert set(g.objects(comments[0], OA.bodyValue)) == {Literal("hello")}
        assert not list(g.objects(comments[0], PROV.wasAttributedTo))
        assert not list(g.objects(comments[0], PROV.wasGeneratedBy))
