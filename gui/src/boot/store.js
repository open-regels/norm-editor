import { defineBoot } from '#q-app/wrappers'
import { useRegelStore } from 'src/stores/regel';
import { useConfigStore } from 'src/stores/config.js'
import Path from 'node:path';
import fs from 'node:fs';


export async function getSourceList(url) {
  try {
    const response = fetch(`${url}/api/getSources`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    }).then(response => {
      return response.json()
    }).then(data => {
      return data.sources
    });

    return response
  } catch (error) {
    console.error(
      'An error occurred while trying to retrieve the available sources from Triply. ',
      error,
    )
    throw error
  }
}

export async function getTasksFromTriply(url) {
  try {
    const response = await fetch(`${url}/api/getTasksFromTriply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ endpoint: 'TNO/editor/sparql' }),
    }).then(response => {
      return response.json()
    }).then(data => {
      return data.tasks
    });

    return response
  } catch (error) {
    console.error(
      'An error occurred while trying to retrieve the available tasks from Triply. ',
      error,
    )
    throw error
  }
}

function setEnvVariablesFromConfig() {
  if (fs.existsSync(Path.resolve(Path.dirname("./"), '/data/config.json'))) {
    const config = fs.readFileSync(Path.resolve(Path.dirname("./"), '/data/config.json'), 'utf-8');
    try {
      const configData = JSON.parse(config);
      return configData
    } catch (e) {
      return {
        int_backend_url: process.env.INT_BACKEND_URL,
        triply_endpoint: process.env.TRIPLY_ENDPOINT,
        triply_dataset: process.env.TRIPLY_DATASET,
        triply_key_r: process.env.TRIPLY_KEY_R,
      }
    }
  } else {
    console.warn('Config file not found at /data/config.json. Using default environment variables.')
    return {
      int_backend_url: process.env.INT_BACKEND_URL,
      triply_endpoint: process.env.TRIPLY_ENDPOINT,
      triply_dataset: process.env.TRIPLY_DATASET,
      triply_key_r: process.env.TRIPLY_KEY_R,
    }
  }

}

export default defineBoot(async ({ store, ssrContext }) => {
  try {
    console.log('Booting store...')
    if (typeof (ssrContext) === 'object' && ssrContext !== null) {
      const regelStore = useRegelStore(store);
      const configData = setEnvVariablesFromConfig()
      const configStore = useConfigStore(store);
      configStore.$state = { ...configData }


      const sources = await getSourceList(configData.int_backend_url).then(sources => {
        return sources
      }).catch(error => {
        console.error("Error retrieving sources from backend: ", error)
        return []
      })

      const tasks = await getTasksFromTriply(configData.int_backend_url).then(tasks => {
        return tasks
      }).catch(error => {
        console.error("Error retrieving tasks from backend: ", error)
        return []
      })

      regelStore.$state = {
        availableTasksInTripleStore: tasks,
        availableSourcesInTripleStore: sources,
      }
    }
  } catch (error) {
    console.error('An error occurred during boot: ', error)
  }

})
