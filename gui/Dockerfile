FROM node:24.13.0 AS build
RUN uname -m > /arch
ARG TARGETOS
ARG TARGETARCH

WORKDIR /app

COPY ./ ./
RUN npm i -g @quasar/cli
RUN npm install

RUN quasar build

FROM nginx:1.31.9-alpine AS production

COPY --from=build /app/dist/spa /usr/share/nginx/html/spa
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 8080
