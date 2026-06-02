FROM node:24.13.0 AS build
RUN uname -m > /arch
ARG TARGETOS
ARG TARGETARCH

WORKDIR /app

COPY ./ ./
RUN npm i -g @quasar/cli
RUN npm install

RUN quasar build -m ssr

FROM node:24.13.0 as production
RUN uname -m > /arch
WORKDIR /app

COPY --from=build /app/dist/ssr /app
COPY --from=build /app/node_modules /app/node_modules

RUN npm install -g pm2
RUN mkdir /data
RUN touch /data/config.json

EXPOSE 8080

CMD ["pm2-runtime", "index.js"]