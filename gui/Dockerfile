FROM node:24.24.0@sha256:94e2ee3f505eff24c7ce2b866a6df9285f9652c42c9beefd1070ec3effc13e1f AS build

WORKDIR /app

# Copy everything first: the package's postinstall (quasar prepare) needs the config.
COPY ./ ./
RUN npm ci
RUN npx quasar build

FROM nginx:1.31.11-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8 AS production

COPY --from=build /app/dist/spa /usr/share/nginx/html/spa
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 8080
