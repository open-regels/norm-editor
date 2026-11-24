FROM node:24.13.0

RUN npm i -g pm2

WORKDIR /app
COPY ./package.json ./package-lock.json ./
RUN npm ci --omit=dev

COPY ./src ./src
RUN chown -R node:node /app

USER node
EXPOSE 3000

CMD ["pm2-runtime", "src/server.js", "--no-auto-exit"]
