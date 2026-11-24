"""Pure post-processing for the token-classification model output.

Kept free of torch/transformers imports so it can be unit-tested without loading
the (large) BERT model. app.py's label_sequence() calls into this after running
inference.
"""

# index -> raw label emitted by the token-classification head
LABEL_LIST = ["O", "V", "ACTOR", "OBJ", "REC"]

# raw label -> the entity name the editor expects
LABEL_MAP = {"V": "Action", "ACTOR": "Actor", "OBJ": "Object", "REC": "Recipient"}


def postprocess_labeled_tokens(tokens, prediction_ids, label_list=LABEL_LIST):
    """Turn (token, prediction-id) pairs into (token, entity-label) pairs.

    Mirrors the tokenizer conventions used by the model:
      - '[CLS]'/'[SEP]' special tokens carrying the 'O' label are dropped;
      - any other 'O' token is labeled 'None';
      - raw labels V/ACTOR/OBJ/REC are renamed via LABEL_MAP;
      - '##' subword continuations are merged into the previous token and inherit
        that token's label.

    Args:
        tokens: list of wordpiece tokens from the tokenizer.
        prediction_ids: list of argmax label indices, aligned with ``tokens``.
        label_list: index -> raw label mapping (defaults to LABEL_LIST).

    Returns:
        list of (token, label) tuples.
    """
    labeled_sequence = []
    for token, prediction in zip(tokens, prediction_ids, strict=False):
        label = label_list[prediction]

        if label == "O":
            # Drop the sentence-boundary specials, keep other tokens as "None"
            if token in ("[CLS]", "[SEP]"):
                continue
            label = "None"
        else:
            label = LABEL_MAP.get(label, label)

        # A "##" token continues the previous word; merge and inherit its label.
        if token.startswith("##"):
            token = token[2:]
            if labeled_sequence:
                prev_token, prev_label = labeled_sequence.pop()
                token = prev_token + token
                label = prev_label

        labeled_sequence.append((token, label))

    return labeled_sequence
