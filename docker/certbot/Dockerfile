FROM certbot/certbot:latest

RUN apk add --no-cache git openssl

RUN pip install --quiet git+https://github.com/octivi/certbot-dns-azure.git

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]
