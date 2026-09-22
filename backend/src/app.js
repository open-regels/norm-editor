import express from 'express';
import cors from 'cors';
import App from '@triply/triplydb';
import N3 from 'n3'
import process from 'process';
import dotenv from 'dotenv';
import bodyParser from 'body-parser';
import SuperAgent from "superagent";
import { fileURLToPath } from 'url';
import fsp from "fs/promises";

dotenv.config();

export async function load_graph(dataset, iri) {
    const graph = await dataset.getGraph(iri)
    const store = await graph.toStore()
    return store
}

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
const app = express();
const port = 3000;
const corsOptions = {
    origin: '*', // Allow all origins, adjust as needed for security
}
app.use(cors(corsOptions));
app.use(bodyParser.json({ limit: '10gb' }));
app.use(bodyParser.urlencoded({ extended: true }));


app.options('*', cors(corsOptions)) // include before other routes

// Example route to fetch data from TriplyDB
app.get('/', (req, res) => {
    res.json({ message: 'Welcome to the Interpretation Editor API!' });
});

app.post('/api/saveTaskAtTriply', cors(corsOptions), async (req, res) => {
    const token = process.env.TRIPLY_KEY_R
    const triply = App.get({ url: process.env.TRIPLY_ENDPOINT, token: token })

    const user = await triply.getAccount('TNO')
    const dataset = await user.getDataset('editor')

    //retrieve sent data
    const data = req.body

    // Get existing graphs from triple store
    const existing_graphs = (await dataset.getGraphs().toArray()).map(graph => graph.graphName)

    // Add data to a local store
    const parser = new N3.Parser({ format: 'application/trig' });
    const local_store = new N3.Store()
    const quads = parser.parse(data.task)
    local_store.addQuads(quads)

    // Remove graphs from the local store that already exist online
    removeExistingGraphs(local_store, existing_graphs)

    if (local_store.size > 0) {
        // Upload the remaining graphs to the triple store
        await dataset.importFromStore(local_store).then((response) => {
            res.status(200).json(
                { message: "Task saved!" }
            )
        }).catch((error) => {
            console.error("Error importing to Triply:", error);
            res.status(error.statusCode).json(
                { message: `Error saving the task! ${error}` }
            )
        }
        );

    } else {
        res.status(500).json(
            { message: "Localstore error. " }
        )
    }

});

app.get('/api/nlp/models', cors(corsOptions), async (req, res) => {
    const model_dir = os.environ.get("MODEL_PATH")

    const contents = await fsp.readdir(model_dir ,{ withFileTypes: true }).then(contents => contents.filter(dirent => dirent.isDirectory()).map(dirent => dirent.name));
    res.status(200).json(
        {
            models: contents
        }
    )
})

app.get('/api/getSources', cors(corsOptions), async (req, res) => {
    try {
        // Docs on request and context https://docs.netlify.com/functions/build/#code-your-function-2
        const token = process.env.TRIPLY_KEY_R;
        const endpoint = process.env.TRIPLY_ENDPOINT + process.env.TRIPLY_DATASET;

        const reply = await SuperAgent.post(endpoint)
            .set("Accept", "application/sparql-results+json")
            .set("Authorization", "Bearer " + token)
            .buffer(true)
            .send({
                query: `
          PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
          PREFIX src: <http://ontology.tno.nl/normengineering/source#>
          SELECT DISTINCT ?iri ?title ?date ?editor WHERE {
            ?iri a src:Source .
            ?iri src:hasTitle ?title .
            ?iri src:editedBy ?editoriri .
            ?event src:generates ?iri ;
              src:ends ?date .
            ?editoriri rdfs:label ?editor .
          } ORDER BY DESC(?date)
          `,
            })
            .accept("json");

        if (reply.body) {
            res.status(200).json(
                {
                    message: "Sources retrieved!",
                    sources: reply.body,
                });
        } else {
            res.status(500).json(
                {
                    message: "Error retrieving sources!"
                }
            )
        }
    } catch (error) {
        res.status(500).json(
            {
                message: "Error retrieving sources!" + error
            }
        )
    }

});


app.post('/api/getTask', cors(corsOptions), async (req, res) => {
    const prefixes = {
        calc: 'http://ontology.tno.nl/normengineering/calculemus#',
        choppr: 'http://ontology.tno.nl/normengineering/choppr#',
        co: 'http://purl.org/co/',
        editor: 'http://ontology.tno.nl/normengineering/editor#',
        flint: 'http://ontology.tno.nl/normengineering/flint#',
        oa: 'http://www.w3.org/ns/oa#',
        owl: 'http://www.w3.org/2002/07/owl#',
        prov: 'http://www.w3.org/ns/prov#',
        rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
        rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
        src: 'http://ontology.tno.nl/normengineering/source#',
        xsd: 'http://www.w3.org/2001/XMLSchema#'
    }
    const token = process.env.TRIPLY_KEY_R
    const triply = App.get({ url: process.env.TRIPLY_ENDPOINT, token: token })
    const task_iri = req.body

    const user = await triply.getAccount('TNO')
    const dataset = await user.getDataset('editor')

    const task_graph = await load_graph(dataset, task_iri.iri)

    const writer = new N3.Writer({ format: 'application/trig', prefixes })
    task_graph.forEach(quad => writer.addQuad(quad)) // Add task data to output

    const required_graphs = task_graph.getObjects(task_iri.iri, `${prefixes.calc}involves`, null) // Get other required graphs (interpretation and sources)

    for (const object of required_graphs) {
        const new_graph = await load_graph(dataset, object.value) // Load the required graph (interpretation or source)
        new_graph.forEach(quad => writer.addQuad(quad)) // Add graph data to output
    }

    let ttlString = null;


    // Print the output
    writer.end((error, output) => {
        if (error) {
            console.error('Error exporting:', error)
            ttlString = error

        } else {
            // output is a string, this can be sent to unwrap_api
            ttlString = output;
        }
    })

    if (ttlString) {
        res.json(
            JSON.stringify({ message: "Task retrieved!", task: ttlString })
        )
    } else {
        res.status(500).json(JSON.stringify({ message: `Issue retrieving the task! Error: ${ttlString}` }))
    }
})

app.post('/api/getTasksFromTriply', cors(corsOptions), async (req, res) => {
    try {

        const token = process.env.TRIPLY_KEY_R;
        const endpoint = process.env.TRIPLY_ENDPOINT + process.env.TRIPLY_DATASET;

        const reply = await SuperAgent.post(endpoint)
            .set('Accept', 'application/sparql-results+json')
            .set('Authorization', 'Bearer ' + token)
            .buffer(true)
            .send({
                query: `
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
        `
            })
            .accept('json')

        res.status(200).json({
            message: 'Tasks retrieved!',
            tasks: reply.body,
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error retrieving tasks!' + error
        })
    }
});


app.post('/api/getSource', cors(corsOptions), async (req, res) => {
    try {
        const iri = req.body.iri

        const token = process.env.TRIPLY_KEY_R;

        const prefixes = {
            calc: 'http://ontology.tno.nl/normengineering/calculemus#',
            choppr: 'http://ontology.tno.nl/normengineering/choppr#',
            co: 'http://purl.org/co/',
            editor: 'http://ontology.tno.nl/normengineering/editor#',
            flint: 'http://ontology.tno.nl/normengineering/flint#',
            oa: 'http://www.w3.org/ns/oa#',
            owl: 'http://www.w3.org/2002/07/owl#',
            prov: 'http://www.w3.org/ns/prov#',
            rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
            rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
            src: 'http://ontology.tno.nl/normengineering/source#',
            xsd: 'http://www.w3.org/2001/XMLSchema#'
        }

        const triply = App.get({ token: token });

        const user = await triply.getAccount('TNO')
        const dataset = await user.getDataset('editor')
        const graph = await dataset.getGraph(iri.iri)

        // Alternatively, get the turtle as a string
        const store = await graph.toStore()
        const writer = new N3.Writer({ format: 'text/turtle', prefixes })
        store.forEach(quad => writer.addQuad(
            quad.subject,
            quad.predicate,
            quad.object
        ))

        let ttlString = null;
        // Print the output
        writer.end((error, output) => {
            if (error) {
                console.error('Error exporting:', error)
            } else {
                // output is a string, this can be sent to unwrap-api
                ttlString = output
            }
        })

        if (ttlString) {
            res.status(200).json(
                { message: "Source retreived!", source: ttlString }
            )

        } else {
            res.status(500).json(
                { message: "Issue with the turtle file!" }
            )
        }
    } catch (error) {
        res.status(500).json(
            { message: `Issue retrieving the source! Error: ${error}, ${JSON.stringify(req.body)}` }
        )
    }
});

// Only start the HTTP server when run directly (node src/app.js), not when this
// module is imported by tests. Vitest sets VITEST in every worker; checking
// process.argv[1] instead would also skip it under pm2-runtime, which is how the
// container starts this file.
if (!process.env.VITEST) {
    app.listen(port, () => {
        console.log(`Backend server running at http://localhost:${port}`);
    });
}

export { app };





