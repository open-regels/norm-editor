FROM python:3.14.11-slim@sha256:6d1ef73b35eb9aa9e2e268517bc82e2e8ec7a74dbac397b46c70b020331084d0

WORKDIR /app
COPY ./requirements.txt ./
RUN pip install --require-hashes -r requirements.txt --no-cache-dir

COPY ./rdf_api ./rdf_api

RUN useradd --create-home app
USER app

EXPOSE 5001
CMD ["gunicorn", "-w", "2", "-b", "0.0.0.0:5001", "rdf_api.app:create_app()"]
