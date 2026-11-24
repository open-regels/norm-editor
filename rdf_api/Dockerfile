FROM python:3.14-slim

WORKDIR /app
COPY ./requirements.txt ./
RUN pip install -r requirements.txt --no-cache-dir

COPY ./rdf_api ./rdf_api

RUN useradd --create-home app
USER app

EXPOSE 5001
CMD ["gunicorn", "-w", "2", "-b", "0.0.0.0:5001", "rdf_api.app:create_app()"]
