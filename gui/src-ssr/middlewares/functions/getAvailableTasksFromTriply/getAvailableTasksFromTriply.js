import SuperAgent from 'superagent';

export default async function getAvailableTasksFromTriplyHandler(req, res){
  try{
    const token = process.env.TRIPLY_KEY_R
    const endpoint = process.env.TRIPLY_ENDPOINT + process.env.TRIPLY_DATASET;

    const reply = await SuperAgent.post(endpoint)
      .set('Accept', 'application/sparql-results+json')
      .set('Authorization', 'Bearer ' + token)
      .buffer(true)
      .send({ query: `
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
      console.log("Received response from Triply: " + JSON.stringify(reply.body))

      if (reply.statusCode !== 200) {
        console.error("Error retrieving tasks from Triply: ", reply.statusCode, reply.body)
        return {
          statusCode: reply.statusCode,
          body: JSON.stringify({ message: 'Error retrieving tasks from Triply, please check the server logs for more details. Error: ' + reply.body }),
        }
      } else {
       return {
          statusCode: 200,
          body: JSON.stringify({
            message: 'Tasks retrieved!',
            tasks: reply.body,
          }),
        }
      }



  } catch (error){
    console.error("Error retrieving tasks from Triply: ", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: 'Internal Server Error, please check the server logs for more details. Error: ' + error }),
    }
    // res.status(500).send('Internal Server Error, please check the server logs for more details.' +error );
    // res.status(500).send('Internal Server Error, please check the server logs for more details.' +error );
  }
}




