import { useRegelStore } from 'src/stores/regel'

const routes = [
  {
    path: '/',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      { path: '', name: 'task', component: () => import('pages/TaskDefinitionPage.vue') },
      { path: 'sources', name: 'sources', component: () => import('pages/SourceCollectionPage.vue') },
      {
        path: 'interpretation',
        name: 'interpretation',
        component: () => import('pages/InterpretationPage.vue'),
      },
      {
        path: 'visualization',
        name: 'visualization',
        component: () => import('pages/VisualizationPage.vue'),
        beforeEnter: (to, from) => {
          // reject the navigation
          var store = useRegelStore();
          console.log(store.$state.selectedNode)
          if (store.$state.selectedNode == null)
            return true
          return true
        },
      },
      { path: 'executable', name: 'executable', component: () => import('pages/ExecutablePage.vue') },
      { path: 'execute', name: 'execute', component: () => import('pages/ExecutePage.vue') },
    ],
  },

  // Always leave this as last one,
  // but you can also remove it
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue'),
  },
]

export default routes
