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

from flask import Flask, jsonify, request
from transformers import AutoModelForTokenClassification, AutoTokenizer
import torch
from flask_cors import CORS, cross_origin
from flask_swagger_ui import get_swaggerui_blueprint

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
    model_path = './bertje_2022_e4'
    model = AutoModelForTokenClassification.from_pretrained(model_path)
    tokenizer = AutoTokenizer.from_pretrained(model_path)
    label_list = ["O", "V", "ACTOR", "OBJ", "REC"]

    tokens = tokenizer.tokenize(tokenizer.decode(tokenizer.encode(sequence)))
    print("tokens", tokens)
    inputs = tokenizer.encode(sequence, return_tensors="pt")
    print("inputs", inputs)
    outputs = model(inputs)[0]
    print("outputs", outputs)
    predictions = torch.argmax(outputs, dim=2)
    print("predictions", predictions)

    labeled_sequence = []

    for idx, (token, prediction) in enumerate(zip(tokens, predictions[0].tolist())):
        label = label_list[prediction]

        # # Skip tokens labeled as "O"
        if label == "O":
            if token == "[CLS]" or token == "[SEP]":
                continue;
            else:
                label = "None"
        elif label == "V":
            label = "Action"
        elif label == "ACTOR":
            label = "Actor"
        elif label == "OBJ":
            label = "Object"
        elif label == "REC":
            label = "Recipient"

        # If token starts with ##, it should be linked to the previous word and have the label of the previous word.
        if token.startswith("##"):
            # Remove the ## prefix
            token = token[2:]
            # Link to the previous word
            if labeled_sequence:
                prev_token, prev_label = labeled_sequence.pop()
                token = prev_token + token
                label = prev_label

        labeled_sequence.append((token, label))

    return labeled_sequence

@app.route('/api/predict', methods=['POST'])
@cross_origin(origins="*")
def predict():
    print("request.text", request.json)
    text = request.json['text']

    labeled_sequence = label_sequence(text)

    response = {
        'text': text,
        'predicted_entities': labeled_sequence
    }

    return jsonify(response)


if __name__ == '__main__':
    app.run(host="0.0.0.0", port=8081, debug=True)
