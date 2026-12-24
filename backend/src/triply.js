import { addAbortSignal } from 'node:stream';
import App from '@triply/triplydb';
import N3 from 'n3';
import SuperAgent from 'superagent';

// How long TriplyDB may be silent before we give up. Below the 60 seconds after which nginx and the
// Application Gateway stop waiting for us, so that the user gets our message and not theirs.
const TIME_LIMIT_MS = 20_000;

// Run `work`, but fail when it makes no progress for TIME_LIMIT_MS. The client itself waits for ever
// when the connection drops halfway through a response with a Content-Length: its node-fetch pipes
// the response into another stream, and a pipe does not pass on that the response was cut off.
// `work` calls progress() after every step, and stops what it can stop when `signal` aborts.
async function withTimeLimit(work) {
    const controller = new AbortController();
    let timer;
    const stalled = new Promise((resolve, reject) => {
        timer = setTimeout(() => {
            const seconds = TIME_LIMIT_MS / 1000;
            reject(Object.assign(new Error(`TriplyDB did not respond for ${seconds} seconds. Please try again.`), { status: 504 }));
            controller.abort();
        }, TIME_LIMIT_MS);
    });
    const progress = () => { if (!controller.signal.aborted) timer.refresh(); };
    try {
        return await Promise.race([work(progress, controller.signal), stalled]);
    } finally {
        clearTimeout(timer);
    }
}

let datasetPromise = null;

// One TriplyDB client/dataset lookup per process. A failed lookup is not cached.
export function getDataset() {
    if (!datasetPromise) {
        const p = withTimeLimit(async (progress) => {
            const triply = App.get({ url: process.env.TRIPLY_ENDPOINT, token: process.env.TRIPLY_KEY_R });
            const account = await triply.getAccount(process.env.TRIPLY_ACCOUNT || 'TNO');
            progress();
            return account.getDataset(process.env.TRIPLY_DATASET_NAME || 'editor');
        });
        datasetPromise = p;
        // Only forget the lookup if no one replaced it in the meantime.
        p.catch(() => { if (datasetPromise === p) datasetPromise = null; });
    }
    return datasetPromise;
}

// Load one named graph of the dataset into an N3 store. Every statement counts as progress, so a
// large graph or a slow connection may take as long as it needs.
export function loadGraph(dataset, iri) {
    return withTimeLimit(async (progress, signal) => {
        const graph = await dataset.getGraph(iri);
        progress();
        const stream = addAbortSignal(signal, await graph.toStream('rdf-js'));
        progress();
        const store = new N3.Store();
        await new Promise((resolve, reject) => {
            stream.on('error', reject).on('end', resolve).on('data', (quad) => {
                store.addQuad(quad);
                progress();
            });
        });
        return store;
    });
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
        .timeout(TIME_LIMIT_MS)
        .send({ query })
        .accept('json');
    return reply.body;
}
