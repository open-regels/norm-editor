"""Tests for scripts/write-sbom.py. No network: the output of the CycloneDX tool is a
fixture, and the repository is a temporary directory. One test runs the real tool when it
is installed, as in sbom.yml. Ported from open-regels/cprmv 71fb758."""

import importlib.util
import json
import shutil
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parent.parent / "write-sbom.py"
spec = importlib.util.spec_from_file_location("write_sbom", SCRIPT)
W = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W)

NLP = ["--component", "nlp-api"]
FILE = "docs/sbom/nlp-api-0.5.0.cdx.json"


def package(line, name, version):
    return {
        "bom-ref": f"requirements-L{line}",
        "description": f"requirements line {line}: {name}=={version}",
        "name": name,
        "purl": f"pkg:pypi/{name}@{version}",
        "type": "library",
        "version": version,
    }


def raw_doc():
    """What the tool returns, cut down."""
    return {
        "bomFormat": "CycloneDX",
        "specVersion": "1.6",
        "serialNumber": "urn:uuid:11111111-1111-1111-1111-111111111111",
        "metadata": {
            "timestamp": "2026-12-24T10:00:00+00:00",
            "tools": {"components": [{"name": "cyclonedx-py", "version": "8.0.1"}]},
        },
        "components": [package(20, "zeta", "2.0"), package(7, "alpha", "1.0")],
        "dependencies": [{"ref": "requirements-L20"}, {"ref": "requirements-L7"}],
    }


@pytest.fixture
def state():
    return {"doc": raw_doc()}


@pytest.fixture
def repo(tmp_path, monkeypatch, state):
    """pyproject.toml has another version than versions.json, as nlp-api has."""
    (tmp_path / "versions.json").write_text('{"nlp-api": "0.5.0"}', encoding="utf-8")
    directory = tmp_path / "nlp_api" / "API_NLP"
    directory.mkdir(parents=True)
    (directory / "pyproject.toml").write_text(
        '[project]\nname = "nlp-api"\nversion = "0.4.0"\n', encoding="utf-8"
    )
    monkeypatch.setattr(
        W, "run_tool", lambda path: json.loads(json.dumps(state["doc"]))
    )
    return tmp_path


def test_the_path_has_the_version_of_versions_json():
    assert W.output_path("nlp-api", {"nlp-api": "0.5.0"}) == FILE


@pytest.mark.parametrize(
    ("component", "versions", "message"),
    [
        ("nope", {"nlp-api": "0.5.0"}, "unknown component"),
        ("gui", {"gui": "0.6.0"}, "unknown component.*write-sbom.mjs"),
        ("nlp-api", {}, "no version"),
        ("nlp-api", {"nlp-api": "../../x"}, "no version"),
        ("nlp-api", {"nlp-api": "0.5.0\n"}, "no version"),
    ],
)
def test_another_component_or_version_is_refused(component, versions, message):
    with pytest.raises(ValueError, match=message):
        W.output_path(component, versions)


def test_the_file_and_its_root_have_the_version_of_versions_json(repo):
    assert W.main(NLP, repo) == 0
    assert [f.name for f in (repo / "docs" / "sbom").iterdir()] == [Path(FILE).name]
    root = json.loads((repo / FILE).read_text(encoding="utf-8"))["metadata"][
        "component"
    ]
    assert (root["name"], root["version"]) == ("nlp-api", "0.5.0")


def test_normalise_removes_what_changes_and_sorts():
    doc = W.normalise(raw_doc(), "nlp-api", "0.5.0")
    assert "serialNumber" not in doc
    assert "timestamp" not in doc["metadata"]
    refs = [p["bom-ref"] for p in doc["components"]]
    assert refs == ["pkg:pypi/alpha@1.0", "pkg:pypi/zeta@2.0"]
    assert all("description" not in p for p in doc["components"])
    assert doc["dependencies"] == [
        {"ref": "nlp-api@0.5.0", "dependsOn": refs},
        {"ref": refs[0]},
        {"ref": refs[1]},
    ]


def test_normalise_ignores_order_and_line_numbers():
    moved = raw_doc()
    moved["components"] = [package(30, "alpha", "1.0"), package(9, "zeta", "2.0")]
    assert W.normalise(moved, "nlp-api", "0.5.0") == W.normalise(
        raw_doc(), "nlp-api", "0.5.0"
    )


def test_normalise_refuses_a_package_twice_or_none():
    twice = raw_doc()
    twice["components"].append(package(40, "alpha", "1.0"))
    with pytest.raises(ValueError, match="more than once"):
        W.normalise(twice, "nlp-api", "0.5.0")
    with pytest.raises(ValueError, match="no packages"):
        W.normalise({**raw_doc(), "components": []}, "nlp-api", "0.5.0")


def test_the_file_is_the_same_twice_with_lf(repo):
    W.main(NLP, repo)
    first = (repo / FILE).read_bytes()
    W.main(NLP, repo)
    assert (repo / FILE).read_bytes() == first
    assert first.endswith(b"}\n") and b"\r" not in first


def test_check_passes_on_a_new_file_whatever_the_tool_version(repo, state):
    W.main(NLP, repo)
    assert W.main([*NLP, "--check"], repo) == 0
    state["doc"]["metadata"]["tools"]["components"][0]["version"] = "9.0.1"
    assert W.main([*NLP, "--check"], repo) == 0


@pytest.mark.parametrize("mode", ["--check", "--verify-release"])
def test_a_missing_file_fails(repo, mode):
    with pytest.raises(RuntimeError, match="is missing"):
        W.main([*NLP, mode], repo)


@pytest.mark.parametrize("mode", ["--check", "--verify-release"])
@pytest.mark.parametrize(
    "change",
    [
        lambda doc: doc.clear(),
        lambda doc: doc["metadata"]["component"].update(name="rdf-api"),
        lambda doc: doc["metadata"]["component"].update(version="0.4.0"),
        lambda doc: doc["components"].clear(),
    ],
    ids=["empty", "another component", "another version", "no packages"],
)
def test_a_file_that_is_not_this_sbom_fails(repo, mode, change):
    W.main(NLP, repo)
    doc = json.loads((repo / FILE).read_text(encoding="utf-8"))
    change(doc)
    (repo / FILE).write_text(json.dumps(doc), encoding="utf-8")
    with pytest.raises(RuntimeError, match="is not the SBOM of nlp-api 0.5.0"):
        W.main([*NLP, mode], repo)


def test_changed_requirements_fail_check_and_warn_on_verify_release(
    repo, state, capsys
):
    W.main(NLP, repo)
    state["doc"]["components"][0] = package(20, "zeta", "2.1")
    with pytest.raises(RuntimeError, match="does not match"):
        W.main([*NLP, "--check"], repo)
    capsys.readouterr()
    assert W.main([*NLP, "--verify-release"], repo) == 0
    assert capsys.readouterr().out.startswith("::warning::")


def test_print_path_does_not_run_the_tool(repo, capsys, monkeypatch):
    monkeypatch.setattr(W, "run_tool", lambda path: pytest.fail("the tool ran"))
    assert W.main([*NLP, "--print-path"], repo) == 0
    assert capsys.readouterr().out == FILE + "\n"
    assert not (repo / "docs").exists()


@pytest.mark.parametrize(
    "argv", [[], [*NLP, "--chec"], [*NLP, "--check", "--print-path"]]
)
def test_wrong_arguments_are_refused(repo, argv):
    with pytest.raises(SystemExit) as stopped:
        W.main(argv, repo)
    assert stopped.value.code == 2
    assert not (repo / "docs").exists()


@pytest.mark.skipif(
    not shutil.which("cyclonedx-py"), reason="cyclonedx-py not installed"
)
def test_the_real_tool_on_hashed_requirements(tmp_path):
    (tmp_path / "rdf_api").mkdir()
    digest = "a" * 64
    (tmp_path / "rdf_api" / "requirements.txt").write_text(
        f"idna==3.10 \\\n    --hash=sha256:{digest}\n    # via x\n", encoding="utf-8"
    )
    text = W.generate(tmp_path, "rdf-api", "1.0.0")
    assert text == W.generate(tmp_path, "rdf-api", "1.0.0")
    doc = json.loads(text)
    assert doc["specVersion"] == W.SPEC_VERSION
    assert [p["purl"] for p in doc["components"]] == ["pkg:pypi/idna@3.10"]
    assert digest in text
    assert tmp_path.name not in text
