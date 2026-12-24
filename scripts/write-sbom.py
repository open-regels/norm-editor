#!/usr/bin/env python3
"""write-sbom.py — write the SBOM (CycloneDX) of a Python component to docs/sbom/.

Ported from open-regels/cprmv 71fb758. scripts/write-sbom.mjs does the same for the
npm components and says what the files are for.

Usage:
  python scripts/write-sbom.py --component rdf-api                   # write the file
  python scripts/write-sbom.py --component rdf-api --check           # exit 1 when it is missing or
                                                                     # does not match requirements.txt
  python scripts/write-sbom.py --component rdf-api --verify-release  # exit 1 when it is missing,
                                                                     # warn when it does not match
  python scripts/write-sbom.py --component rdf-api --print-path      # print its path only

Both checks also fail when the file is not the SBOM of that component and version.

Components: rdf-api, nlp-api

The file is docs/sbom/<component>-<version>.cdx.json, with the version in
versions.json; the one in pyproject.toml is not used. It lists requirements.txt, which
is what the image installs, and not requirements-dev.txt.

Needs `cyclonedx-py` on the PATH, from the package and version below. With uv, nothing
has to be installed:
  uvx --from cyclonedx-bom==<version> python scripts/write-sbom.py --component rdf-api

The tool's output is changed, so that the same requirements give the same bytes on
every machine:
  - the serial number and the time are left out;
  - the tool names a package after its line in the file, which moves when another line
    does. The package URL replaces that name, and the description, which quotes the
    line, is left out;
  - everything is sorted.
requirements.txt does not say in a form the tool reads which package needs which, so
the root component depends on every package.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# The same version as in .github/workflows/sbom.yml; scripts/check-versions.mjs compares
# the two and Renovate moves them together.
TOOL = "cyclonedx-bom==8.0.1"
# Written out, so that a new version of the tool cannot change it unnoticed.
SPEC_VERSION = "1.6"

# component -> directory with its requirements.txt
COMPONENT_DIRS = {"rdf-api": "rdf_api", "nlp-api": "nlp_api/API_NLP"}


def output_path(component: str, versions: dict) -> str:
    """From the repository root, with forward slashes on every platform."""
    if component not in COMPONENT_DIRS:
        raise ValueError(
            f"unknown component '{component}'; this script knows "
            f"{' and '.join(COMPONENT_DIRS)}, scripts/write-sbom.mjs the npm components"
        )
    version = versions.get(component)
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", str(version)):
        raise ValueError(
            f"versions.json has no version x.y.z for {component}: {version!r}"
        )
    return f"docs/sbom/{component}-{version}.cdx.json"


def normalise(raw: dict, component: str, version: str) -> dict:
    """The tool's document, the same on every run. See the top of this file."""
    doc = {k: v for k, v in raw.items() if k != "serialNumber"}
    metadata = {k: v for k, v in raw.get("metadata", {}).items() if k != "timestamp"}
    root = f"{component}@{version}"
    metadata["component"] = {
        "bom-ref": root,
        "name": component,
        "type": "application",
        "version": version,
    }
    doc["metadata"] = metadata

    packages = []
    for package in raw.get("components", []):
        package = {k: v for k, v in package.items() if k != "description"}
        package["bom-ref"] = package["purl"]
        packages.append(package)
    packages.sort(key=lambda package: package["bom-ref"])
    refs = [package["bom-ref"] for package in packages]
    if not refs:
        raise ValueError("the tool found no packages")
    if len(set(refs)) != len(refs):
        raise ValueError("a package is in the requirements more than once")
    doc["components"] = packages
    doc["dependencies"] = [{"ref": root, "dependsOn": refs}]
    doc["dependencies"] += [{"ref": ref} for ref in refs]
    return doc


def run_tool(requirements: Path) -> dict:
    tool = shutil.which("cyclonedx-py")
    if not tool:
        raise RuntimeError(f"cyclonedx-py not found. Run: pip install {TOOL}")
    command = [tool, "requirements", str(requirements), "--sv", SPEC_VERSION]
    command += ["--output-reproducible", "--of", "JSON", "-o", "-"]
    result = subprocess.run(command, capture_output=True, encoding="utf-8", check=False)
    if result.returncode != 0:
        raise RuntimeError(f"cyclonedx-py failed:\n{result.stderr.strip()}")
    return json.loads(result.stdout)


def generate(root: Path, component: str, version: str) -> str:
    raw = run_tool(root / COMPONENT_DIRS[component] / "requirements.txt")
    doc = normalise(raw, component, version)
    return json.dumps(doc, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def is_sbom_of(text: str, component: str, version: str) -> bool:
    """Whether a file is what its name says: the SBOM of this component and version."""
    doc = json.loads(text)
    root = doc.get("metadata", {}).get("component", {})
    named = (root.get("name"), root.get("version")) == (component, version)
    return named and bool(doc.get("components"))


def same_content(a: str, b: str) -> bool:
    """Another version of the tool alone does not make a file out of date."""

    def comparable(text: str) -> dict:
        doc = json.loads(text)
        doc.get("metadata", {}).pop("tools", None)
        return doc

    return comparable(a) == comparable(b)


def main(argv: list[str], root: Path = ROOT) -> int:
    # allow_abbrev: `--c` must not mean `--check` or `--component`.
    parser = argparse.ArgumentParser(prog="write-sbom.py", allow_abbrev=False)
    parser.add_argument("--component", required=True)
    modes = parser.add_mutually_exclusive_group()
    for mode in ("--check", "--verify-release", "--print-path"):
        modes.add_argument(mode, action="store_true")
    args = parser.parse_args(argv)

    versions = json.loads((root / "versions.json").read_text(encoding="utf-8"))
    path = output_path(args.component, versions)
    if args.print_path:
        print(path)
        return 0

    file = root / path
    command = f"python scripts/write-sbom.py --component {args.component}"
    checking = args.check or args.verify_release
    if checking and not file.exists():
        raise RuntimeError(f"{path} is missing. Run: {command}")

    version = versions[args.component]
    current = file.read_text(encoding="utf-8") if checking else ""
    if checking and not is_sbom_of(current, args.component, version):
        raise RuntimeError(
            f"{path} is not the SBOM of {args.component} {version}. Run: {command}"
        )

    generated = generate(root, args.component, version)
    if not checking:
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(generated, encoding="utf-8", newline="\n")
        print(f"{path}: {len(json.loads(generated)['components'])} packages")
    elif same_content(current, generated):
        print(f"✅ {path} matches requirements.txt")
    elif args.check:
        raise RuntimeError(f"{path} does not match requirements.txt. Run: {command}")
    else:
        print(
            f"::warning::{path} does not match requirements.txt, which has changed "
            "since the SBOM was written"
        )
    return 0


if __name__ == "__main__":
    # The Windows console has no ✅ in its own encoding.
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    try:
        sys.exit(main(sys.argv[1:]))
    except (RuntimeError, ValueError, OSError) as error:
        print(f"❌ {error}", file=sys.stderr)
        sys.exit(1)
