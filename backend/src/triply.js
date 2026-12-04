import App from '@triply/triplydb';
import SuperAgent from 'superagent';

let datasetPromise = null;

// One TriplyDB client/dataset lookup per process. A failed lookup is not cached.
export function getDataset() {
    if (!datasetPromise) {
        const p = (async () => {
            const triply = App.get({ url: process.env.TRIPLY_ENDPOINT, token: process.env.TRIPLY_KEY_R });
            const account = await triply.getAccount(process.env.TRIPLY_ACCOUNT || 'TNO');
            return account.getDataset(process.env.TRIPLY_DATASET_NAME || 'editor');
        })();
        datasetPromise = p;
        // Only forget the lookup if no one replaced it in the meantime.
        p.catch(() => { if (datasetPromise === p) datasetPromise = null; });
    }
    return datasetPromise;
}

// Load one named graph of the dataset into an N3 store.
export async function loadGraph(dataset, iri) {
    const graph = await dataset.getGraph(iri);
    return graph.toStore();
}

// Test hook: forget the memoised dataset.
export function resetTriplyForTests() {
    datasetPromise = null;
}

// Run a SPARQL SELECT against the configured Triply SPARQL service; resolves with the JSON results.
export async function sparqlSelect(query) {
    const endpoint = process.env.TRIPLY_ENDPOINT + process.env.TRIPLY_DATASET;
    const reply = await SuperAgent.post(endpoint)
        .set('Accept', 'application/sparql-results+json')
        .set('Authorization', 'Bearer ' + process.env.TRIPLY_KEY_R)
        .buffer(true)
        .send({ query })
        .accept('json');
    return reply.body;
}
