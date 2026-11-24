import app as app_module


def test_model_loaded_once_per_path(monkeypatch):
    calls = {"model": 0, "tokenizer": 0}

    def fake_model(path):
        calls["model"] += 1
        return object()

    def fake_tokenizer(path):
        calls["tokenizer"] += 1
        return object()

    monkeypatch.setattr(
        app_module.AutoModelForTokenClassification, "from_pretrained", fake_model
    )
    monkeypatch.setattr(app_module.AutoTokenizer, "from_pretrained", fake_tokenizer)

    app_module.load_model.cache_clear()
    try:
        first = app_module.load_model("some/path")
        second = app_module.load_model("some/path")
        assert first is second
        assert calls == {"model": 1, "tokenizer": 1}
    finally:
        app_module.load_model.cache_clear()


def test_predict_error_returns_json_500(monkeypatch):
    def boom(sequence, model_path):
        raise RuntimeError("boom")

    monkeypatch.setattr(app_module.os.path, "exists", lambda p: True)
    monkeypatch.setattr(app_module, "label_sequence", boom)

    client = app_module.app.test_client()
    response = client.post("/api/predict", json={"text": "hallo"})

    assert response.status_code == 500
    assert response.json == {"error": "Prediction failed"}


def test_predict_happy_path_returns_text_model_and_entities(monkeypatch):
    seen = {}

    def fake_label(sequence, model_path):
        seen["path"] = model_path
        return [("hallo", "Actor")]

    monkeypatch.setattr(app_module.os.path, "exists", lambda p: True)
    monkeypatch.setattr(app_module, "label_sequence", fake_label)

    response = app_module.app.test_client().post(
        "/api/predict", json={"text": "hallo", "model": "legal-bert-dutch-english"}
    )

    assert response.status_code == 200
    assert response.json == {
        "text": "hallo",
        "model": "legal-bert-dutch-english",
        "predicted_entities": [["hallo", "Actor"]],
    }
    assert seen["path"].endswith("legal-bert-dutch-english")


def test_predict_unknown_model_falls_back_to_default(monkeypatch):
    monkeypatch.setattr(app_module.os.path, "exists", lambda p: True)
    monkeypatch.setattr(app_module, "label_sequence", lambda s, p: [])

    response = app_module.app.test_client().post(
        "/api/predict", json={"text": "hallo", "model": "nope"}
    )

    assert response.json["model"] == app_module.DEFAULT_MODEL


def test_predict_rejects_non_json_body():
    response = app_module.app.test_client().post(
        "/api/predict", data="x", content_type="text/plain"
    )
    assert response.status_code == 400
    assert "error" in response.json


def test_predict_rejects_missing_text():
    response = app_module.app.test_client().post("/api/predict", json={"model": "x"})
    assert response.status_code == 400
    assert "error" in response.json


def test_health_is_ok_without_loading_a_model(monkeypatch):
    def fail(*a, **k):
        raise AssertionError("model must not load")

    monkeypatch.setattr(app_module, "load_model", fail)
    response = app_module.app.test_client().get("/health")
    assert response.status_code == 200
    assert response.json == {"status": "ok"}


def test_empty_allowed_origins_falls_back_to_default(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "")
    assert app_module.allowed_origins() == ["http://localhost:8080"]
    monkeypatch.setenv("ALLOWED_ORIGINS", "http://a.example, http://b.example")
    assert app_module.allowed_origins() == ["http://a.example", "http://b.example"]
