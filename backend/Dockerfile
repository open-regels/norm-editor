FROM node:24.24.0@sha256:94e2ee3f505eff24c7ce2b866a6df9285f9652c42c9beefd1070ec3effc13e1f

RUN npm i -g pm2@7.1.4

WORKDIR /app
COPY ./package.json ./package-lock.json ./
RUN npm ci --omit=dev

COPY ./src ./src
RUN chown -R node:node /app

USER node
EXPOSE 3000

CMD ["pm2-runtime", "src/server.js", "--no-auto-exit"]
