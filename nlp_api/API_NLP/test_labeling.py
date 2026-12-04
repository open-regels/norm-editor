"""Unit tests for the token post-processing logic (labeling.py).

These import only labeling.py, so they run without torch/transformers or the
BERT model. Label indices follow LABEL_LIST: O=0, V=1, ACTOR=2, OBJ=3, REC=4.
"""

from labeling import postprocess_labeled_tokens


class TestSpecialTokens:
    def test_drops_cls_and_sep_specials(self):
        result = postprocess_labeled_tokens(["[CLS]", "de", "[SEP]"], [0, 2, 0])
        assert result == [("de", "Actor")]

    def test_labels_other_o_tokens_as_none(self):
        assert postprocess_labeled_tokens(["xyz"], [0]) == [("xyz", "None")]


class TestLabelRemapping:
    def test_renames_raw_labels_to_entity_names(self):
        tokens = ["a", "b", "c", "d"]
        ids = [1, 2, 3, 4]  # V, ACTOR, OBJ, REC
        result = postprocess_labeled_tokens(tokens, ids)
        assert [label for _, label in result] == [
            "Action",
            "Actor",
            "Object",
            "Recipient",
        ]


class TestSubwordMerging:
    def test_merges_hash_continuation_into_previous_token(self):
        # "ver" + "##bod" -> "verbod", inheriting the previous token's label
        assert postprocess_labeled_tokens(["ver", "##bod"], [1, 1]) == [
            ("verbod", "Action")
        ]

    def test_continuation_inherits_previous_label_even_if_its_own_differs(self):
        # second token would be O/None on its own, but it inherits "Actor"
        assert postprocess_labeled_tokens(["loop", "##t"], [2, 0]) == [
            ("loopt", "Actor")
        ]

    def test_leading_continuation_with_no_previous_token_just_strips_the_prefix(self):
        # no previous token to merge into: keep its own (mapped) label
        assert postprocess_labeled_tokens(["##bod"], [1]) == [("bod", "Action")]

    def test_chained_continuations_merge_into_one_token(self):
        assert postprocess_labeled_tokens(["on", "##der", "##deel"], [3, 0, 0]) == [
            ("onderdeel", "Object")
        ]


class TestFullSequence:
    def test_realistic_mixed_sentence(self):
        tokens = ["[CLS]", "de", "koning", "ver", "##biedt", "iets", "[SEP]"]
        ids = [0, 2, 1, 1, 0, 0, 0]  # O, ACTOR, V, V, O(merged), O, O
        result = postprocess_labeled_tokens(tokens, ids)
        assert result == [
            ("de", "Actor"),
            ("koning", "Action"),
            ("verbiedt", "Action"),
            ("iets", "None"),
        ]

    def test_empty_input(self):
        assert postprocess_labeled_tokens([], []) == []
