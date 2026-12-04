import N3 from 'n3';

// Keep in sync with contracts/namespaces.json (checked by test/unit/rdf.test.js);
// the Docker build context is backend/, so the JSON cannot be imported at runtime.
export const PREFIXES = {
    calc: 'http://ontology.tno.nl/normengineering/calculemus#',
    choppr: 'http://ontology.tno.nl/normengineering/choppr#',
    co: 'http://purl.org/co/',
    dc: 'http://purl.org/dc/terms/',
    dc1: 'http://purl.org/dc/elements/1.1/',
    editor: 'http://ontology.tno.nl/normengineering/editor#',
    flint: 'http://ontology.tno.nl/normengineering/flint#',
    oa: 'http://www.w3.org/ns/oa#',
    owl: 'http://www.w3.org/2002/07/owl#',
    prov: 'http://www.w3.org/ns/prov#',
    rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
    src: 'http://ontology.tno.nl/normengineering/source#',
    xsd: 'http://www.w3.org/2001/XMLSchema#'
};

// Serialise a store (or any quad iterable with forEach) with the shared prefixes.
// Graph names are kept for quad-aware formats such as application/trig and
// dropped for plain Turtle.
export function storeToString(store, format) {
    const dropGraph = /turtle/i.test(format);
    return new Promise((resolve, reject) => {
        const writer = new N3.Writer({ format, prefixes: PREFIXES });
        store.forEach(quad => writer.addQuad(
            dropGraph ? N3.DataFactory.triple(quad.subject, quad.predicate, quad.object) : quad
        ));
        writer.end((error, output) => (error ? reject(error) : resolve(output)));
    });
}
