FROM node:24.13.0 AS build
RUN uname -m > /arch
ARG TARGETOS
ARG TARGETARCH

WORKDIR /app
COPY ./ ./
RUN npm i -g pm2
RUN npm ci
EXPOSE 3000
ENV DEBUG=express:*

CMD ["pm2-runtime", "src/app.js", "--no-auto-exit"]
