FROM alpine:latest
RUN apk update
RUN apk add py-pip
FROM python:3.14
RUN pip install --upgrade pip pip-tools typing-extensions
WORKDIR /app
COPY . /app
EXPOSE 8081
RUN pip --no-cache-dir install -r requirements.txt
CMD ["python3", "app.py"]

