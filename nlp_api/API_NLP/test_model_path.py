"""/api/predict from request to answer, with a real (made-up) model on disk.

test_app.py replaces the model with a stub; this file runs the real loading,
tokenising and inference code, so an update of transformers, tokenizers or torch
that breaks them fails here. The model is a one-layer BERT whose weights are set
by hand to give each token a known label, so the expected answer is exact.
"""

import pytest
import torch
from transformers import BertConfig, BertForTokenClassification, BertTokenizer

import app as app_module
from labeling import LABEL_LIST

# token -> the label the model must give it
VOCAB = {
    "[PAD]": "O",
    "[UNK]": "O",
    "[CLS]": "O",
    "[SEP]": "O",
    "[MASK]": "O",
    "de": "O",
    "een": "O",
    "aan": "O",
    "burge": "ACTOR",
    "##meester": "ACTOR",
    "verleent": "V",
    "vergunning": "OBJ",
    "aanvrager": "REC",
}


def save_model(directory):
    """Save a model and tokenizer that label every token as VOCAB says."""
    directory.mkdir()
    vocab_file = directory / "vocab.txt"
    vocab_file.write_text("\n".join(VOCAB) + "\n", encoding="utf-8")
    BertTokenizer(str(vocab_file), do_lower_case=True).save_pretrained(directory)

    model = BertForTokenClassification(
        BertConfig(
            vocab_size=len(VOCAB),
            hidden_size=8,
            num_hidden_layers=1,
            num_attention_heads=2,
            intermediate_size=8,
            num_labels=len(LABEL_LIST),
        )
    )
    # With every weight zero, attention and the feed-forward layer add nothing and
    # the token's embedding reaches the classifier: one-hot on its label.
    with torch.no_grad():
        for parameter in model.parameters():
            parameter.zero_()
        for module in model.modules():
            if isinstance(module, torch.nn.LayerNorm):
                module.weight.fill_(1)
        for index, label in enumerate(VOCAB.values()):
            model.bert.embeddings.word_embeddings.weight[
                index, LABEL_LIST.index(label)
            ] = 1
        for index in range(len(LABEL_LIST)):
            model.classifier.weight[index, index] = 1
    model.save_pretrained(directory)


@pytest.fixture
def model_path(tmp_path, monkeypatch):
    save_model(tmp_path / app_module.DEFAULT_MODEL)
    monkeypatch.setenv("MODEL_PATH", str(tmp_path))
    app_module.load_model.cache_clear()
    yield tmp_path
    app_module.load_model.cache_clear()


def test_predict_with_a_model_from_disk(model_path):
    text = "De burgemeester verleent een vergunning aan de aanvrager"
    response = app_module.app.test_client().post("/api/predict", json={"text": text})

    assert response.status_code == 200
    assert response.json["predicted_entities"] == [
        ["de", "None"],
        ["burgemeester", "Actor"],
        ["verleent", "Action"],
        ["een", "None"],
        ["vergunning", "Object"],
        ["aan", "None"],
        ["de", "None"],
        ["aanvrager", "Recipient"],
    ]
