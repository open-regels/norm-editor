
import { alertWidget } from '../helpers/alertWidget.js'
import { useConfigStore } from 'src/stores/config.js'

export async function fetchNlpPrediction(text) {
  try {
    const response = await fetch(`/api/predict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': process.env.X_API_KEY,
      },
      body: JSON.stringify({ text }),
    })

    if (!response.ok) {
      throw new Error('An error occurred during the prediction request.')
    }

    const data = await response.json()
    return data
  } catch (error) {
    throw new Error('An error occurred during the prediction request: ' + error.message)
  }
}

/*
  Converts the JSON structure supported by the editor to RDF
 */
export async function convertToRDF(dataset, showWidget = true) {
  try {
    const response = await fetch(`/api/process_and_save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': process.env.X_API_KEY,
      },
      body: dataset,
    })

    if (!response.ok) {
      throw new Error('An error occurred while sending the data.')
    }

    const data = await response.text()
    if (showWidget) {
      alertWidget('success', 'Successful conversion to RDF!')
    }

    return data
  } catch (error) {
    if (showWidget) {
      alertWidget(
        'error',
        'An error occurred while converting data to rdf! Details:' + error.message,
      )
    }

    throw new Error('An error occurred while converting data to rdf: ' + error.message)
  }
}

/*
  Converts RDF text to json structure as used by the editor
 */
export async function convertRDFToJSON(rdfString, json = false) {
  try {
    const response = await fetch(`/api/process_graph`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/turtle',
      },
      body: rdfString,
    }).then(response => {
      return response.json()
    }).then(data => {
      return data
    })
    return { body: response, statusCode: 200 }
  } catch (error) {
    alertWidget('error', 'An error occurred while converting data to rdf! Details:' + error.message)
    console.error('An error occurred while converting data to rdf: ' + error.message)
    return { body: { error: 'An error occurred while converting data to rdf! Details:' + error.message }, statusCode: 500 }
  }
}

// retrieves the available sources stored at TriplyDB
export async function getSourceList(url) {
  try {
    const response = await fetch(`/api/getSources`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {

      // Custom message for failed HTTP codes
      if (response.status === 404) throw new Error("404, Not found");
      if (response.status === 401) throw new Error("401, Unauthorized");

      if (response.status === 500)
        throw new Error("500, internal server error");

      // For any other server error
      throw new Error(`${response.status}, ${response.statusText}`);
    } else {
      const sources = await response.json();
      return sources.sources;
    }

    // const sources = await sourceHandler(
    //   {
    //     headers: {
    //       'Content-Type': 'application/json',
    //       'Access-Control-Allow-Origin': '*',
    //     },
    //   },
    //   { endpoint: 'TNO/editor/sparql' },
    // )

    // return sources.sources
  } catch (error) {
    alertWidget(
      'error',
      'An error occurred while trying to retrieve the available sources from Triply. ' + error,
    )
    console.error(
      'An error occurred while trying to retrieve the available sources from Triply. ',
      error,
    )
  }
}

//retrieves source from Triply, specified by iri
export async function getSourceFromTriply(iri) {
  try {
    const response = await fetch(`/api/getSource`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ iri: iri }),
    })

    if (!response.ok) {
      // Custom message for failed HTTP codes
      if (response.status === 404) throw new Error('404, Not found')
      if (response.status === 500) throw new Error('500, internal server error')
      // For any other server error
      throw new Error(`${response.status}, ${response.statusText}`)
    } else {
      // Retrieve the text content of the Turtle file
      const ttlContent = await response.json()
      
      // convert the graph to JSONLD via the unwrap-api
      const jsonSource = await convertRDFToJSON(ttlContent.source, true)
      return jsonSource
    }
  } catch (error) {
    alertWidget(
      'error',
      'An error occurred while trying to retrieve the source from Triply. ' + error,
    )
    console.error('An error occurred while trying to retrieve the source from Triply. ', error)
  }
}

export async function getTasksFromTriply() {
  var configStore = useConfigStore()
  var url = configStore.int_backend_url
  try {
    // const tasks = await taskHandler(
    //   {
    //     headers: {
    //       'Content-Type': 'application/json',
    //     },
    //   },
    //   { endpoint: 'TNO/editor/sparql' },
    // )


    const response = await fetch(`/api/getTasksFromTriply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ endpoint: 'TNO/editor/sparql' }),
    })

    if (!response.ok) {

      // Custom message for failed HTTP codes
      if (response.status === 404) throw new Error("404, Not found");
      if (response.status === 401) throw new Error("401, Unauthorized");
      if (response.status === 500)
        throw new Error("500, internal server error");

      // For any other server error
      throw new Error(`${response.status}, ${response.statusText}`);
    } else {
      const tasks = await response.json();
      return tasks.tasks;
    }


  } catch (error) {
    // throw new Error(error);
    //error handling
    alertWidget(
      'error',
      'An error occurred while trying to retrieve the available tasks from Triply. ' + error,
    )
    console.error(
      'An error occurred while trying to retrieve the available tasks from Triply. ' + error,
    )
  }
}

export async function getTaskFromTriply(iriQuery) {
  var configStore = useConfigStore()
  var url = configStore.ext_backend_url
  return await fetch(`/api/getTask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ iri: iriQuery }),
  }).then(response => {
    return response.json()
  }).then(data => {
    return JSON.parse(data)
  }).then(
    tasks => {
      alertWidget('success', 'The task has been loaded successfully!')
      return { body: tasks.task, statusCode: 200 };
    }
  ).catch(error => {
    console.error('Error retrieving task from Triply: ', error)
    alertWidget('error', 'An error occurred while retrieving the task from Triply. ' + error)
    return null
  })
}

export async function saveTask(taskInRdf) {
  try {
    var configStore = useConfigStore()
    var url = configStore.int_backend_url
    const resp = await fetch(`/api/saveTaskAtTriply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ task: taskInRdf }),
    })

    if (!resp.ok) {
      // Custom message for failed HTTP codes
      if (resp.status === 404) throw new Error('404, Not found')
      if (resp.status === 401) throw new Error(`401, ${resp.statusText}`)
      if (resp.status === 500) throw new Error(`500, internal server error, ${resp.statusText}`)
      // For any other server error
      throw new Error(`${resp.status},${resp.statusText}`)
    } else {
      // successful request
      const data = await resp.json()
      alertWidget('success', 'The task has been saved successfully!')
      return { status: resp.status, message: data.message }
    }
  } catch (error) {
    alertWidget('error', 'An error occurred while trying to save the task at TriplyDB. ' + error)
    console.error(error)
    return { message: error }
  }
}
