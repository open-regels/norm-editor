"""Unit tests for the pure helper functions in main.py.

These cover the IRI utilities and id generators, which have no external
dependencies. The end-to-end JSON->Flint RDF conversion is exercised separately
by the golden-file tests in test_wrap_up.py.
"""

import re

from rdflib import URIRef

from main import (
    convert_id_to_iri,
    generate_named_graph_id,
    generate_unique_uri,
    is_iri,
)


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


class TestConvertIdToIri:
    def test_passes_an_existing_iri_through_unchanged(self):
        result = convert_id_to_iri("http://ns/", "http://example.org/x")
        assert result == URIRef("http://example.org/x")

    def test_prefixes_a_plain_id_with_the_namespace(self):
        result = convert_id_to_iri("http://ns/", "myid")
        assert result == URIRef("http://ns/myid")

    def test_always_returns_a_uriref(self):
        assert isinstance(convert_id_to_iri("http://ns/", "myid"), URIRef)
        assert isinstance(convert_id_to_iri("http://ns/", "http://example.org/x"), URIRef)


class TestIdGenerators:
    def test_named_graph_id_has_expected_shape(self):
        # Graph_<14-digit timestamp>_<uuid4>
        assert re.fullmatch(r"Graph_\d{14}_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", generate_named_graph_id())

    def test_named_graph_ids_are_unique(self):
        assert generate_named_graph_id() != generate_named_graph_id()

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
