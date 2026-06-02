import App from '@triply/triplydb'
import N3 from 'n3'

async function load_graph(dataset, iri) {
  const graph = await dataset.getGraph(iri)
  const store = await graph.toStore()
  return store
}

export default async function getTaskFromTriplyHandler(request, response) {
  try {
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

    const triply = App.get({ url: "https://api.open-regels.triply.cc/", token: token })
    const task_iri = request.body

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

        ttlString = output;
      }
    })

    if (ttlString) {
      return {
        statusCode: 200,
        body: JSON.stringify({ message: "Task retrieved!", task: ttlString })
      }
    }
    else {
      return {
        statusCode: 500,
        body: JSON.stringify({ message: `Issue retrieving the task! Error: ${ttlString}` })
      }
    }

  } catch (error) {
    console.error("Error retrieving task from Triply: ", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: `Issue retrieving the task! Error: ${error}` })
    }
  }



}
