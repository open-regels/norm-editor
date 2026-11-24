"""process_source: text content belongs to the fragment of its own snippet."""

from rdflib import RDF, XSD, Literal, URIRef

from rdf_api.to_rdf import process_source
from rdf_api.vocab import SRC

URI = URIRef("http://example.org/annotation/1")


def _fragments(graph):
    return list(graph.subjects(RDF.type, SRC.TextFragment))


class TestProcessSourceText:
    def test_text_only_snippet_gets_its_own_fragment(self):
        graph = process_source({"snippets": [{"text": "alleen tekst"}]}, URI)

        (fragment,) = _fragments(graph)
        assert list(graph.objects(fragment, SRC.hasContent)) == [
            Literal("alleen tekst", datatype=XSD.string)
        ]

    def test_text_is_not_attached_to_the_previous_snippets_fragment(self):
        graph = process_source(
            {
                "snippets": [
                    {"characterRange": [0, 5], "text": "eerste"},
                    {"text": "tweede"},
                ]
            },
            URI,
        )

        fragments = _fragments(graph)
        assert len(fragments) == 2
        contents = [
            [str(c) for c in graph.objects(fragment, SRC.hasContent)]
            for fragment in fragments
        ]
        assert sorted(contents) == [["eerste"], ["tweede"]]

    def test_snippet_without_text_gets_no_content(self):
        graph = process_source({"snippets": [{"characterRange": [1, 3]}]}, URI)

        (fragment,) = _fragments(graph)
        assert list(graph.objects(fragment, SRC.hasContent)) == []
