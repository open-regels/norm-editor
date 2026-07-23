# Wrap Up API

The Wrap Up API serves as an interface that enables the reception of JSON data from the Norm Editor. It is designed to serialize this data into RDF (Resource Description Framework) format and subsequently store it in Triply, a Triplestore system. The ontology employed for structuring data into RDF is FLINT.

## Folder Internal Organization

The internal organization of the Wrap Up Api project folder can be outlined as follows:

- **main.py**: This is the central Python script serving two primary functions: 

1. Conversion of JSON Data to RDF: It contains functions that are responsible for structuring JSON data into RDF format. This transformation process is particularly tailored to align with the expressivity of FLINT ontology. By structuring the data against the expressivity of FLINT, it ensures that the conversion not only adheres to RDF standards but also fully leverages the semantic and structural capabilities inherent in the FLINT framework.  
  **To convert Editor JSONs to RDF manually**, see also $3628147.

2. Endpoint Definition: This part of the script establishes the API endpoint, creating a crucial point of interaction for the Norm Editor. Through this endpoint, the Norm Editor can connect to the Wrap Up Api. The primary functionalities facilitated by this connection include: A) Sending JSON Data: The Norm Editor sends JSON data to the Wrap Up Api via this endpoint; B) Transformation into RDF: Upon receiving the JSON data, the Wrap Up Api employs the defined conversion functions to convert this data into RDF format, adhering to the expressivity of the FLINT ontology; C) Sending Data to Triply, Triplestore: After the conversion, the RDF-formatted data is then sent to Triply, a Triplestore system, for storage and further usage.

- **Test Folder**: This folder contains various test files. These files are specifically used for testing the functions that convert and structure data from JSON to RDF. The tests ensure that the conversion aligns with the expressivity of the FLINT ontology, which is crucial for maintaining data integrity and consistency. Additionally, within this folder, there is a Jupyter Notebook where the conversion functions have been designed and developed. The notebook can be used to easily test and refine the functions.    

- **test_wrap_up.py**: This Python script is designed to automate testing for the conversion of editor JSON files to Flint RDF format. Utilizing the unittest framework and the [parameterized library](https://pypi.org/project/parameterized/), it dynamically generates tests for each JSON file located in the Tests directory, comparing the conversion output against expected RDF outcomes stored as .ttl files. It uses RDFlib's graph comparison features to ensure that the generated RDF graph is isomorphic to the expected graph. In cases where a test fails due to non-isomorphic graphs, the script outputs the differences. To execute the test suite, run the script from the command line: ```python test_wrap_up.py```

- **test_helpers.py / test_routes.py**: Complementary unit tests that don't depend on the golden fixtures. `test_helpers.py` covers the pure helpers in `main.py` (`is_iri`, `convert_id_to_iri`, the id generators); `test_routes.py` uses Flask's test client to check the `/process_and_save` and `/process_and_send` endpoints, stubbing the conversion and Triply upload so the tests stay hermetic and offline.

### Dependencies

Dependencies are declared in `pyproject.toml` (runtime deps under `[project.dependencies]`,
test-only deps under the `dev` extra). The `requirements*.txt` files are **generated,
hashed lockfiles** — do not edit them by hand.

```bash
pip install -r requirements.txt          # runtime only
pip install -r requirements-dev.txt      # runtime + test deps (self-contained)
```

To regenerate the lockfiles after changing `pyproject.toml` (needs `pip-tools`, run on
a Python matching the Dockerfile — 3.11 for this service):

```bash
pip-compile --generate-hashes --strip-extras -o requirements.txt pyproject.toml
pip-compile --generate-hashes --strip-extras --extra dev -o requirements-dev.txt pyproject.toml
```

### Running the tests

```bash
pip install -r requirements-dev.txt
pytest                      # runs every test_*.py (helpers, routes, and the golden suite)
pytest test_helpers.py test_routes.py   # just the hermetic unit/route tests
```


