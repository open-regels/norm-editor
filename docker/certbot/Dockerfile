FROM certbot/certbot:v5.12.1@sha256:413b8d8eecba42541b89c2e0fa9bcc858ac110447371a7f4fd79b789283344dc

RUN apk add --no-cache git openssl

RUN pip install --quiet git+https://github.com/octivi/certbot-dns-azure.git@090514294e1b0e590d36bb65532be85cdbd02489

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]
