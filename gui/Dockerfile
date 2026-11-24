FROM node:24.13.0 AS build

WORKDIR /app

# Copy everything first: the package's postinstall (quasar prepare) needs the config.
COPY ./ ./
RUN npm ci
RUN npx quasar build

FROM nginx:1.31.9-alpine AS production

COPY --from=build /app/dist/spa /usr/share/nginx/html/spa
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 8080
