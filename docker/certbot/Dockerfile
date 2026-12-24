FROM certbot/certbot:v5.11.0@sha256:4f127fb6dd85678252f90895a50ff724508d0623f159c8c846fb4203a012b430

RUN apk add --no-cache git openssl

RUN pip install --quiet git+https://github.com/octivi/certbot-dns-azure.git@090514294e1b0e590d36bb65532be85cdbd02489

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]
