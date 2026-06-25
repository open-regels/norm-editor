const routes = [
  // The whole app shell lives in App.vue (top NavigationBar + activeView content),
  // so the router is only kept for Quasar's sake; MainLayout renders an empty
  // page container that is never displayed.
  {
    path: '/',
    component: () => import('layouts/MainLayout.vue'),
  },

  // Always leave this as last one,
  // but you can also remove it
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue'),
  },
]

export default routes
