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
import os
from flask import Flask, jsonify, request, make_response
from transformers import AutoModelForTokenClassification, AutoTokenizer
from transformers.utils.logging import disable_progress_bar

import torch
from flask_cors import CORS, cross_origin
from flask_swagger_ui import get_swaggerui_blueprint

from labeling import postprocess_labeled_tokens
disable_progress_bar()
SWAGGER_URL="/swagger"
API_URL="/static/swagger.json"

swagger_ui_blueprint = get_swaggerui_blueprint(
    SWAGGER_URL,
    API_URL,
    config={
        'app_name': 'Access API'
    }
)

app = Flask(__name__)
app.register_blueprint(swagger_ui_blueprint, url_prefix=SWAGGER_URL)
app.config['JSON_AS_ASCII'] = False

# to allow requests from the domain where the editor (Vue app) is hosted I use flask-cors package.
CORS(app)

# Here, I use the NLP preprocessing step for texts sequences. It works with selected segments and sequences in the text.
# However, when I tried with the full long source texts, it threw an error in the log of the editor.
# This may be due to the tokenization process because transformes models have a maximum token limit
# if a text exceeds the limit, it needs to be splitted into smaller chunks.
# Therefore, I created and slightly modified the preprocessing function to get as imput the full text.
# The slightly modified preprocessing step for long texts is left hereunder as comment.

# def label_sequence(sequence):
#     model_path = './bertje_2022_e4'
#     model = AutoModelForTokenClassification.from_pretrained(model_path)
#     tokenizer = AutoTokenizer.from_pretrained(model_path)
#     label_list = ["O", "ACTION", "ACTOR", "OBJECT", "RECIPIENT"]
#
#     max_length = tokenizer.model_max_length
#
#
#     chunks = [sequence[i : i + max_length] for i in range(0, len(sequence), max_length)]
#
#     labeled_sequence = []
#
#     for chunk in chunks:
#         tokens = tokenizer.tokenize(tokenizer.decode(tokenizer.encode(chunk)))
#         inputs = tokenizer.encode(chunk, return_tensors="pt")
#         outputs = model(inputs)[0]
#         predictions = torch.argmax(outputs, dim=2)
#
#         labeled_sequence.extend(
#             [(token, label_list[prediction]) for token, prediction in zip(tokens, predictions[0].tolist())]
#         )
#
#     return labeled_sequence


def label_sequence(sequence):
    """
    Can be used to label a single text sequence, as opposed to multiple sequences (in a csv file or a dataset object).
    """

    model_path = os.environ.get("MODEL_PATH", './bertje_2022_e4')
    model = AutoModelForTokenClassification.from_pretrained(model_path)
    tokenizer = AutoTokenizer.from_pretrained(model_path)

    tokens = tokenizer.tokenize(tokenizer.decode(tokenizer.encode(sequence)))
    inputs = tokenizer.encode(sequence, return_tensors="pt")
    outputs = model(inputs)[0]
    predictions = torch.argmax(outputs, dim=2)

    # Post-processing (label remapping + ## subword merging) lives in labeling.py
    # so it can be unit-tested without loading the model.
    return postprocess_labeled_tokens(tokens, predictions[0].tolist())

@app.route('/api/predict', methods=['POST'])
@cross_origin(origins="*")
def predict():
    try:
        app.logger.info("Request: %s", request.json)
        text = request.json['text']

        labeled_sequence = label_sequence(text)

        response = {
            'text': text,
            'predicted_entities': labeled_sequence
        }

        return jsonify(response)
    except Exception as e:
        app.logger.error("An error occurred: %s", e)

        response = make_response(e, 500)
        return response


if __name__ == '__main__':
    app.run(host="0.0.0.0", port=8081, debug=True)
