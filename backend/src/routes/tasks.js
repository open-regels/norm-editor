import { Router } from 'express';
import N3 from 'n3';
import { asyncHandler } from '../asyncHandler.js';
import { getDataset, loadGraph, sparqlSelect } from '../triply.js';
import { PREFIXES, storeToString } from '../rdf.js';

export const tasksRouter = Router();

// Remove from the local store any graph whose name already exists online, so
// only new graphs get uploaded. Mutates and returns the store. Exported for testing.
export function removeExistingGraphs(localStore, existingGraphNames) {
    localStore.getGraphs().forEach(graph => {
        if (existingGraphNames.includes(graph.value)) {
            // This graph already exists online, remove it before uploading
            localStore.removeQuads(localStore.getQuads(null, null, null, graph.value))
        }
    });
    return localStore
}

tasksRouter.post('/api/saveTaskAtTriply', asyncHandler(async (req, res) => {
    const dataset = await getDataset()

    //retrieve sent data
    const data = req.body

    // Get existing graphs from triple store
    const existing_graphs = (await dataset.getGraphs().toArray()).map(graph => graph.graphName)

    // Add data to a local store
    const parser = new N3.Parser({ format: 'application/trig' });
    const local_store = new N3.Store()
    try {
        local_store.addQuads(parser.parse(data.task))
    } catch (err) {
        // malformed TriG is the client's fault
        err.status = 400
        throw err
    }

    // Remove graphs from the local store that already exist online
    removeExistingGraphs(local_store, existing_graphs)

    if (local_store.size > 0) {
        // Upload the remaining graphs to the triple store; failures go to the error middleware
        await dataset.importFromStore(local_store)
        res.status(200).json({ message: "Task saved!" })
    } else {
        res.status(500).json({ message: "Localstore error. " })
    }
}));

tasksRouter.post('/api/getTask', asyncHandler(async (req, res) => {
    const task_iri = req.body
    const dataset = await getDataset()

    const task_graph = await loadGraph(dataset, task_iri.iri)
    const output = task_graph.getQuads()

    const required_graphs = task_graph.getObjects(task_iri.iri, `${PREFIXES.calc}involves`, null) // Get other required graphs (interpretation and sources)

    for (const object of required_graphs) {
        const new_graph = await loadGraph(dataset, object.value) // Load the required graph (interpretation or source)
        output.push(...new_graph.getQuads()) // Add graph data to output
    }

    // The string can be sent to rdf-api
    const ttlString = await storeToString(output, 'application/trig')
    res.json({ message: "Task retrieved!", task: ttlString })
}))

tasksRouter.post('/api/getTasksFromTriply', async (req, res) => {
    try {
        const tasks = await sparqlSelect(`
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX calc: <http://ontology.tno.nl/normengineering/calculemus#>
        SELECT  ?iri ?title ?date ?editor WHERE {
          ?iri a calc:Task .
          ?iri rdfs:label ?title .
          OPTIONAL {
            ?iri calc:hasEditedDate ?date .
          }
          OPTIONAL {
            ?iri calc:hasEditor ?editoriri .
            ?editoriri rdfs:label ?editor .
          }
        } ORDER BY DESC(?date)
        `);

        res.status(200).json({ message: 'Tasks retrieved!', tasks });
    } catch (error) {
        res.status(500).json({ message: 'Error retrieving tasks!' + error })
    }
});
