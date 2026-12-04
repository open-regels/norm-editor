"""Vocabulary shared by both directions of the editor JSON <-> Flint RDF mapping.

The namespaces mirror contracts/namespaces.json; tests/test_vocab.py asserts
they stay equal, so change the contract first.
"""

import re

from rdflib import OWL, PROV, RDF, RDFS, XSD, BNode, Namespace, URIRef
from rfc3987 import parse

CALC = Namespace("http://ontology.tno.nl/normengineering/calculemus#")
CHOPPR = Namespace("http://ontology.tno.nl/normengineering/choppr#")
CO = Namespace("http://purl.org/co/")
DC = Namespace("http://purl.org/dc/terms/")
DC1 = Namespace("http://purl.org/dc/elements/1.1/")
EDITOR = Namespace("http://ontology.tno.nl/normengineering/editor#")
FLINT = Namespace("http://ontology.tno.nl/normengineering/flint#")
OA = Namespace("http://www.w3.org/ns/oa#")
SRC = Namespace("http://ontology.tno.nl/normengineering/source#")

NS: dict[str, Namespace] = {
    "calc": CALC,
    "choppr": CHOPPR,
    "co": CO,
    "dc": DC,
    "dc1": DC1,
    "editor": EDITOR,
    "flint": FLINT,
    "oa": OA,
    "owl": Namespace(str(OWL)),
    "prov": Namespace(str(PROV)),
    "rdf": Namespace(str(RDF)),
    "rdfs": Namespace(str(RDFS)),
    "src": SRC,
    "xsd": Namespace(str(XSD)),
}

# Choppr mints source document IRIs under this base, and the editor's JSON-LD
# source docs use it as their @base
CHOPPR_BASE = "http://choppr.app/"

# Editor fact subTypeIds and the Flint class each one stands for
FACT_SUBTYPES: dict[str, URIRef] = {
    "action": FLINT.Action,
    "object": FLINT.Object,
    "agent": FLINT.Agent,
    "duty": FLINT.Duty,
    "condition": FLINT.BooleanFact,
}

# Triply names blank nodes with skolem IRIs under this path
TRIPLY_GENID = ".well-known/genid"
# A skolem IRI in serialized RDF; group 1 is the original blank node label
TRIPLY_GENID_RE = re.compile(r"<[^<]+" + re.escape(TRIPLY_GENID) + r"/([a-z0-9]+)>")


def is_iri(string) -> bool:
    try:
        parse(str(string), rule="IRI")
        return True
    except ValueError:
        return False


def id_to_iri(id: str, namespace=EDITOR) -> URIRef:
    """If id is already an IRI, return it. Otherwise, mint one in the namespace."""
    if is_iri(id):
        return URIRef(id)
    return URIRef(f"{namespace}{id}")


def iri_to_id(node) -> str | None:
    """Editor id of a frame node: the local name in the editor namespace, None for a
    blank node, the full IRI otherwise."""
    parts = str(node).split(str(EDITOR))
    if len(parts) == 2:
        return parts[1]
    if isinstance(node, BNode):
        return None
    return node


def function_shorthand(iri) -> str:
    """Local name of a Flint function IRI (e.g. flint:and -> "and"); other IRIs as is."""
    parts = str(iri).split(str(FLINT))
    if len(parts) == 2:
        return parts[1]
    return iri
