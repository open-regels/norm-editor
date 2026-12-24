# Regenerating the expected `.ttl` gold files

The `.ttl` files in this folder are **generated from the current conversion
output**, not authored independently. They characterise what
`rdf_api.to_rdf.task_to_dataset` currently produces for each `fixtures/*.json`
fixture, so the golden tests in `tests/to_rdf/test_wrap_up.py` catch *changes*
in conversion output.

> ⚠️ Because they are generated from current behaviour, a passing test only means
> "output is unchanged", not "output is semantically correct". When you change
> the conversion on purpose, review the diff of these files before committing it.
> The prefix numbers (`ns1`, `ns2`) can change on every run. That is no change in the
> output: the tests compare the graphs.

To regenerate (from the `rdf_api/` directory, with the test deps installed —
see `requirements-dev.txt`):

```python
python - <<'PY'
import glob, json
from pathlib import Path
from tests.to_rdf.test_wrap_up import fixture_to_graph

for f in sorted(glob.glob('tests/to_rdf/fixtures/*.json')):
    g = fixture_to_graph(json.load(open(f)))
    out = Path('tests/to_rdf/fixtures/expected') / Path(f).with_suffix('.ttl').name
    g.serialize(destination=str(out), format='turtle')
    print(f'wrote {out} ({len(g)} triples)')
PY
```

`fixture_to_graph` is the single source of truth shared with the test: it wraps
old bare-list fixtures under `{"frames": [...]}` and flattens the returned
`Dataset` to the union of its triples.
