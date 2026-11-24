import { Router } from 'express';
import { getDataset, loadGraph, sparqlSelect } from '../triply.js';
import { storeToString } from '../rdf.js';

export const sourcesRouter = Router();

sourcesRouter.get('/api/getSources', async (req, res) => {
    try {
        const sources = await sparqlSelect(`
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
          `);

        if (sources) {
            res.status(200).json({ message: "Sources retrieved!", sources });
        } else {
            res.status(500).json({ message: "Error retrieving sources!" });
        }
    } catch (error) {
        res.status(500).json({ message: "Error retrieving sources!" + error });
    }
});

sourcesRouter.post('/api/getSource', async (req, res) => {
    try {
        const iri = req.body.iri;

        const dataset = await getDataset();
        const store = await loadGraph(dataset, iri.iri);
        const ttlString = await storeToString(store, 'text/turtle');

        if (ttlString) {
            res.status(200).json({ message: "Source retreived!", source: ttlString });
        } else {
            res.status(500).json({ message: "Issue with the turtle file!" });
        }
    } catch (error) {
        res.status(500).json(
            { message: `Issue retrieving the source! Error: ${error}, ${JSON.stringify(req.body)}` }
        );
    }
});
