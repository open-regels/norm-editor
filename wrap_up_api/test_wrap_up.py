import json
from main import process_json_data
from pathlib import Path
from rdflib import Graph
import rdflib.compare
import unittest
from parameterized import parameterized
# https://stackoverflow.com/questions/32899/how-do-you-generate-dynamic-parameterized-unit-tests-in-python
# https://github.com/wolever/parameterized


def fixture_to_graph(test_json):
    """Convert a fixture's JSON into a single rdflib.Graph.

    Handles the two shapes present in the Tests folder:
      - current object form: {"frames": [...], "sourceDocs": [...], ...}
      - older bare-list form: [frame, frame, ...] (wrapped under "frames")

    process_json_data returns an rdflib.Dataset (one or more named graphs), so we
    flatten it to the union of its triples. The gold-standard .ttl files are
    single (turtle) graphs, and graph isomorphism ignores graph names anyway.

    The .ttl files under Tests/expected are generated from this exact function
    (see scripts note in Tests/expected/README-regeneration.md); they therefore
    characterise the *current* conversion output rather than an independently
    authored gold standard.
    """
    data = {"frames": test_json} if isinstance(test_json, list) else test_json
    dataset = process_json_data(data, return_as_graph=True, use_bnodes=True)
    graph = Graph()
    for s, p, o, _ in dataset.quads((None, None, None, None)):
        graph.add((s, p, o))
    return graph


class WrapTest(unittest.TestCase):
    """
    A test case for the conversion of editor JSON to Flint RDF.

    The test is applied for each "*.json" file in the tests folder.
    The tests folder also contains corresponding "*.ttl" files
    that specify the expected output of the conversion.
    """

    @parameterized.expand(Path("./Tests").glob("*.json"))
    def test(self, test_case_path):
        """
        The test function converts the test case in JSON to RDF,
        and checks whether the result matches the expected RDF output.
        """
        with open(test_case_path, "r") as test_file:
            test_json = json.load(test_file)
        rdf_data = fixture_to_graph(test_json)
        # Check that some RDF is generated
        self.assertTrue(len(rdf_data))
        # We want to compare the candidate rdf data
        # to a "gold standard", expected outcome.
        # First, check that a file describing the expected outcome exists.
        expected_path_name = Path(test_case_path.with_suffix(".ttl").name)
        expected_path = Path("./Tests/expected") / expected_path_name
        self.assertTrue(expected_path.exists())
        # Load the RDF data
        expected_rdf = Graph()
        expected_rdf.parse(expected_path, format="turtle")
        # Compare the two graphs
        self.compare_graphs(rdf_data, expected_rdf)

    def compare_graphs(self, rdf_data, expected_rdf):
        """
            To check that the candidate and gold standard graphs are "the same",
            we check graph isomorphism.
            https://rdflib.readthedocs.io/en/stable/_modules/rdflib/compare.html
        """
        graphs_are_isomorphic = rdflib.compare.isomorphic(
            rdf_data,
            expected_rdf
        )
        if not graphs_are_isomorphic:
            # The graphs are not the same; for debugging, we want to
            # find the differences.
            # Cast the graphs to IsomorphicGraphs to ignore irrelevant differences
            # (could be that this step is also done under the hood, I don't know)
            iso_data = rdflib.compare.to_isomorphic(rdf_data)
            iso_expected = rdflib.compare.to_isomorphic(expected_rdf)
            # Print all relevant differences between the two graphs
            _, in_data, in_expected = rdflib.compare.graph_diff(
                iso_data, iso_expected
            )
            print(
                f"""
                These triples are only in the test data graph:
                {in_data}

                And these triples are only in the gold standard graph:
                {in_expected}
                """
            )
        # Assertion to trigger test failure if needed
        self.assertTrue(graphs_are_isomorphic)

if __name__ == '__main__':
    unittest.main()
