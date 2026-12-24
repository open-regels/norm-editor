FROM python:3.14.11-slim@sha256:6d1ef73b35eb9aa9e2e268517bc82e2e8ec7a74dbac397b46c70b020331084d0

WORKDIR /app
COPY ./requirements.txt ./
RUN pip install --require-hashes -r requirements.txt --no-cache-dir

COPY ./app.py ./labeling.py ./
COPY ./static ./static

RUN useradd --create-home app
USER app

EXPOSE 8081
# One worker: each worker would load its own copy of the model.
CMD ["gunicorn", "-w", "1", "--threads", "4", "--timeout", "120", "-b", "0.0.0.0:8081", "app:app"]
