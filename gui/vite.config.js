// import { defineConfig, loadEnv } from "vite";
// import vue from "@vitejs/plugin-vue";
// // import { quasar, transformAssetUrls } from "@quasar/vite-plugin";

// // https://vitejs.dev/config/
// export default defineConfig(({ mode }) => {
//   const env = loadEnv(mode, process.cwd(), '')
//   // console.table(env)
//   return {
//     define: { 'process': process },

//     build: {
//       sourcemap: true,

//     },
//     plugins: [
//       vue({
//         // template: { transformAssetUrls },
//       }),
//     ],
//     server: {
//       proxy: {
//         "/config": {
//           target: "http://localhost:3000/configurations",
//           secure: false,
//           changeOrigin: true,
//         },
//         "/api/predict": {
//           target: env.VITE_NLP_BACKEND_URL,
//           secure: false,
//           changeOrigin: true,
//         },
//         "/api/wrapUp": {
//           target: env.VITE_WRAP_UP_BACKEND_URL,
//           secure: false,
//           changeOrigin: true,
//           rewrite: (path) => path.replace(/^\/api\/wrapUp/, ""),
//         },
//         "/api/unwrap": {
//           target: env.VITE_UNWRAP_BACKEND_URL,
//           secure: false,
//           changeOrigin: true,
//           rewrite: (path) => path.replace(/^\/api\/unwrap/, ""),
//         },
//       }
//       // "/api/serverless/getSources": {
//       //   target: "/netlify/functions/getAvailableSourcesFromTriply",
//       //   secure: false,
//       //   changeOrigin: true,
//       //   // rewrite: (path) => path.replace(/^\/netlify\/functions/, ""),
//       // },
//       // "/api/serverless/getSource": {
//       //   target: "/netlify/functions/getSourceFromTriply",
//       //   secure: false,
//       //   changeOrigin: true,
//       //   // rewrite: (path) => path.replace(/^\/netlify\/functions/, ""),
//       // },
//       // "/api/serverless/getAvailableTasks": {
//       //   target: "/netlify/functions/getAvailableTasksFromTriply",
//       //   secure: false,
//       //   changeOrigin: true,
//       // },
//       // "/api/getTask": {
//       //   target: "/backend/api/getTask",
//       //   secure: false,
//       //   changeOrigin: true,
//       // },
//       // "/api/serverless/saveTask": {
//       //   target: "/netlify/functions/saveTask",
//       //   secure: false,
//       //   changeOrigin: true,
//       // },
//     }
//   }
// }
// )
