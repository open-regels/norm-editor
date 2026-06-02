import { defineSsrMiddleware } from '#q-app/wrappers'
import express from 'express'
// "async" is optional;
// more info on params: https://v2.quasar.dev/quasar-cli-vite/developing-ssr/ssr-middleware

function verifyRequest(req, res, buf, encoding) {
  // The raw body is contained in 'buf'
  console.log("Verifying request. Raw body buffer: ", buf);
  const rawBody = buf.toString(encoding);
  console.log("Raw body of the request: ", rawBody);
};

export default defineSsrMiddleware(async ({ app /*, resolveUrlPath, publicPath, render */ }) => {
  // something to do with the server "app"
  app.use(express.json({ verify: verifyRequest }))
})
