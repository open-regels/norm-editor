"""Flask app for both directions of the editor JSON <-> Flint RDF mapping."""

import logging
import os

from flask import Flask, Response, jsonify, request
from flask_cors import CORS
from rdflib.plugins.parsers.notation3 import BadSyntax

from .from_rdf import graph_to_task, parse_rdf
from .to_rdf import task_to_trig

log = logging.getLogger(__name__)

DEFAULT_ALLOWED_ORIGINS = "http://localhost:8080"

# What parse_rdf raises for bad input: BadSyntax for invalid Turtle/TriG,
# IndexError / AssertionError for input cut off mid-statement or mid-literal
# (rdflib internals), ValueError (incl. UnicodeDecodeError) for undecodable bytes.
PARSE_ERRORS = (BadSyntax, IndexError, AssertionError, ValueError)


def allowed_origins() -> list[str]:
    """Origins from the comma-separated ALLOWED_ORIGINS; unset or empty means the default."""
    origins = [
        o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()
    ]
    return origins or [DEFAULT_ALLOWED_ORIGINS]


def create_app(config: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = (
        200 * 1024 * 1024
    )  # Set maximum request size to 200 MB (below nginx client_max_body_size)
    if config:
        app.config.update(config)
    CORS(app, origins=allowed_origins())

    @app.get("/health")
    def health():
        return jsonify(status="ok")

    @app.post("/process_graph")
    def process_graph():
        # Check if the Content-Type header is 'text/turtle'
        if request.headers.get("Content-Type") not in ("text/turtle", "text/trig"):
            return jsonify(error="Content-Type must be text/turtle or text/trig"), 400
        # Decode and parse; whatever fails here is the client's input
        try:
            graph = parse_rdf(request.data.decode("utf-8"))
        except PARSE_ERRORS as e:
            app.logger.info("Unparseable RDF: %s", e)
            return jsonify(error="Could not parse the RDF"), 400
        # Convert the graph to editor JSON data model
        try:
            return jsonify(graph_to_task(graph))
        except Exception:
            app.logger.exception("Conversion to editor JSON failed")
            return jsonify(error="Conversion failed"), 500

    @app.post("/process_and_save")
    def process_and_save():
        log.info("Received request to /process_and_save endpoint")
        task = request.get_json(silent=True)
        if not isinstance(task, dict):
            return jsonify(error="Body must be a JSON object"), 400
        try:
            trig = task_to_trig(task)
        except Exception:
            app.logger.exception("Conversion to TriG failed")
            return jsonify(error="Conversion failed"), 500
        return Response(trig, mimetype="application/trig")

    return app
