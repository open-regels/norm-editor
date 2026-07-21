# Regenerating the expected `.ttl` gold files

The `.ttl` files in this folder are **generated from the current conversion
output**, not authored independently. They characterise what `main.py`'s
`process_json_data` currently produces for each `Tests/*.json` fixture, so the
golden tests in `test_wrap_up.py` catch *changes* in conversion output.

> ⚠️ Because they are generated from current behaviour, a passing test only means
> "output is unchanged", not "output is semantically correct". When you change
> the conversion on purpose, review the diff of these files before regenerating.

To regenerate (from the `wrap_up_api/` directory, with the test deps installed —
see `requirements-dev.txt`):

```python
python - <<'PY'
import glob, json
from pathlib import Path
from test_wrap_up import fixture_to_graph

for f in sorted(glob.glob('Tests/*.json')):
    g = fixture_to_graph(json.load(open(f)))
    out = Path('Tests/expected') / Path(f).with_suffix('.ttl').name
    g.serialize(destination=str(out), format='turtle')
    print(f'wrote {out} ({len(g)} triples)')
PY
```

`fixture_to_graph` is the single source of truth shared with the test: it wraps
old bare-list fixtures under `{"frames": [...]}` and flattens the returned
`Dataset` to the union of its triples.
