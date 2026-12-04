#    Copyright 2023 Nederlandse Organisatie voor Toegepast Natuur-
#     wetenschappelijk Onderzoek TNO / TNO, Netherlands Organisation for
#     applied scientific research

#    Licensed under the Apache License, Version 2.0 (the "License");
#    you may not use this file except in compliance with the License.
#    You may obtain a copy of the License at

#        http://www.apache.org/licenses/LICENSE-2.0

#    Unless required by applicable law or agreed to in writing, software
#    distributed under the License is distributed on an "AS IS" BASIS,
#    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
#    See the License for the specific language governing permissions and
#    limitations under the License.
import functools
import os

import torch
from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_swagger_ui import get_swaggerui_blueprint
from transformers import AutoModelForTokenClassification, AutoTokenizer
from transformers.utils.logging import disable_progress_bar

from labeling import postprocess_labeled_tokens

disable_progress_bar()
SWAGGER_URL = "/swagger"
API_URL = "/static/swagger.json"

swagger_ui_blueprint = get_swaggerui_blueprint(
    SWAGGER_URL, API_URL, config={"app_name": "Access API"}
)

app = Flask(__name__)
app.register_blueprint(swagger_ui_blueprint, url_prefix=SWAGGER_URL)
app.config["JSON_AS_ASCII"] = False

# to allow requests from the domain where the editor (Vue app) is hosted I use flask-cors package.
DEFAULT_ALLOWED_ORIGINS = "http://localhost:8080"


def allowed_origins() -> list[str]:
    """Origins from the comma-separated ALLOWED_ORIGINS; unset or empty means the default."""
    origins = [
        o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()
    ]
    return origins or [DEFAULT_ALLOWED_ORIGINS]


CORS(app, origins=allowed_origins())

# Registry of selectable NLP models, keyed by the value the frontend sends.
# The default entry keeps honouring the existing MODEL_PATH env var so current
# deployments are unaffected. Add more entries here to expose them in the GUI.
DEFAULT_MODEL = "bertje_2022_e4"
AVAILABLE_MODELS: dict[str, str] = {
    "bertje_2022_e4": "bertje_2022_e4",
    "legal-bert-dutch-english": "legal-bert-dutch-english",
}


@functools.lru_cache(maxsize=4)
def load_model(path: str) -> tuple[AutoModelForTokenClassification, AutoTokenizer]:
    """Load (model, tokenizer) for ``path`` once; later calls reuse the cached pair."""
    model = AutoModelForTokenClassification.from_pretrained(path)
    tokenizer = AutoTokenizer.from_pretrained(path)
    return model, tokenizer


def label_sequence(sequence, model_path):
    """
    Can be used to label a single text sequence, as opposed to multiple sequences (in a csv file or a dataset object).

    ``model_path`` is the filesystem path of the model directory to load (cached
    by ``load_model``).
    """
    model, tokenizer = load_model(model_path)

    tokens = tokenizer.tokenize(tokenizer.decode(tokenizer.encode(sequence)))
    inputs = tokenizer.encode(sequence, return_tensors="pt")
    outputs = model(inputs)[0]
    predictions = torch.argmax(outputs, dim=2)

    # Post-processing (label remapping + ## subword merging) lives in labeling.py
    # so it can be unit-tested without loading the model.
    return postprocess_labeled_tokens(tokens, predictions[0].tolist())


@app.get("/health")
def health():
    """Liveness probe; deliberately does not load a model."""
    return jsonify(status="ok")


@app.route("/api/predict", methods=["POST"])
def predict():
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not isinstance(body.get("text"), str):
        return jsonify(error="Request body must be JSON with a string 'text'"), 400
    try:
        text = body["text"]
        model_key = body.get("model")
        app.logger.debug("Predict request for model: %s", model_key)
        model_path = f"{os.environ.get('MODEL_PATH', './')}/{AVAILABLE_MODELS.get(model_key, AVAILABLE_MODELS[DEFAULT_MODEL])}"

        if not os.path.exists(model_path):
            return jsonify(
                {"text": text, "error": "Model does not exist on filesystem."}
            ), 500

        labeled_sequence = label_sequence(text, model_path)
        response = {
            "text": text,
            "model": model_key if model_key in AVAILABLE_MODELS else DEFAULT_MODEL,
            "predicted_entities": labeled_sequence,
        }

        return jsonify(response)
    except Exception:
        app.logger.exception("Prediction failed")

        return jsonify(error="Prediction failed"), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8081, debug=os.getenv("FLASK_DEBUG") == "1")
