# Pipeline supply-chain posture

Policy: nothing a pipeline downloads or runs may float. Use a commit hash, digest,
package hash or exact version wherever one exists. "Could not run" is a failed
check, never a clean one. The regime is that of `open-regels/lvg` (npm) and
`open-regels/cprmv` (Python). `acc` is the integration branch and what acceptance
runs; `main` is what production runs.

It covers GitHub (`open-regels/norm-editor`). `.gitlab-ci.yml` still works, but is
outside it; see "Open items".

## Manual prerequisites

State on 24 December 2026, read from GitHub; that of the Azure identities is what the
owner's script reported that day.

| Setting                                                | State                                                                              |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Default branch                                         | `acc`                                                                              |
| Renovate GitHub App                                    | installed; it opened #2 to propose a configuration, which `renovate.json` replaces |
| Dependabot alerts                                      | on; Renovate's security updates depend on them                                     |
| Dependabot security updates                            | off, and must stay off: they would open pull requests that ignore `renovate.json`  |
| Secret scanning and push protection                    | on; a transfer to another owner switches them off, so check after one              |
| Repository secret `SEMGREP_APP_TOKEN`                  | set                                                                                |
| Labels `security`, `ci` and `dependencies`             | exist                                                                              |
| Environment `acceptance`                               | accepts `acc` only                                                                 |
| Environment `production`                               | accepts `main`, and `acc` for the scheduled certificate renewal                    |
| Azure identities `norm-editor-acc`, `norm-editor-prod` | four narrow roles each and no role on the subscription, since 24 December 2026     |
| Branch rulesets                                        | **not there yet**; see "Branch rulesets"                                           |

To check the first ones:
`gh api repos/open-regels/norm-editor --jq '{default_branch, security_and_analysis}'`.

## Pinned

| Dependency                         | Pin                                                                                       | Version | Maintained by                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| `actions/checkout`                 | `3d3c42e5aac5ba805825da76410c181273ba90b1`                                                | v7.0.1  | Renovate                                                                                                                   |
| `actions/setup-node`               | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`                                                | v7.2.0  | Renovate                                                                                                                   |
| `actions/setup-python`             | `6d4fd22b20465ccc0f7354476588e8df7c9ca0e0`                                                | v7.1.0  | Renovate                                                                                                                   |
| `azure/login`                      | `a641126d1b8aa4d1fa005f4f92df94a3a4c4c906`                                                | v3.1.0  | Renovate                                                                                                                   |
| `zizmorcore/zizmor-action`         | `45d7276c9ca790aabd705e31ca99c6185c3e76dd`                                                | v0.8.1  | Renovate                                                                                                                   |
| Base images                        | tag and digest in every Dockerfile and `docker-compose.yml`                               | there   | Renovate, one pull request for all                                                                                         |
| Node.js in the workflows           | `NODE_VERSION` in `ci.yml` and `zizmor.yml`, `node-version` in `deploy-production.yml`    | there   | Renovate, with the Node image                                                                                              |
| Python in the workflows            | `PYTHON_VERSION` in `ci.yml` and `zizmor.yml`                                             | there   | Renovate, with the Python image                                                                                            |
| npm packages                       | `backend/package-lock.json`, `gui/package-lock.json`: exact versions and integrity hashes | there   | Renovate                                                                                                                   |
| Python packages, `rdf_api`         | `requirements.txt` and `requirements-dev.txt`: exact versions and hashes                  | there   | Renovate                                                                                                                   |
| Python packages, `nlp_api/API_NLP` | the same                                                                                  | there   | **by hand** for now; Renovate for security updates only (see below)                                                        |
| pm2                                | `npm i -g` in `backend/Dockerfile`; its own dependencies float                            | there   | Renovate (custom manager)                                                                                                  |
| certbot Azure plugin               | commit in `docker/certbot/Dockerfile`; its own dependencies float                         | there   | Renovate (custom manager), follows the plugin's `main`                                                                     |
| pip-tools                          | `scripts/pip-compile.sh` and `constraints` in `renovate.json`; its own dependencies float | there   | Renovate (custom manager), both files in one pull request                                                                  |
| zizmor                             | `version` in `zizmor.yml`; the action runs it by digest                                   | 1.29.0  | **by hand**, after the action, which knows only the versions of its time                                                   |
| Renovate config validator          | `npx` in `zizmor.yml`; its own dependencies float                                         | 44.50.3 | **by hand**                                                                                                                |
| semgrep                            | `pip install` in `semgrep.yml`; no hash, its own dependencies float                       | 1.176.1 | **by hand**                                                                                                                |
| gitleaks                           | tag and digest in `ci.yml`                                                                | v8.30.0 | **by hand**; the tag is in `.gitlab-ci.yml` too                                                                            |
| ruff                               | `pip install` in `ci.yml`; no hash, it has no dependencies                                | 0.17.6  | **by hand**, with `.gitlab-ci.yml`                                                                                         |
| Python packages, `contracts`       | `requirements.in`, four exact versions; `requirements.txt`, with hashes                   | there   | **by hand**, the four with `.gitlab-ci.yml`; Renovate for security updates only                                            |
| setuptools                         | `>=61` in the `pyproject.toml` of `rdf_api` and `nlp_api/API_NLP`; **not pinned**         | -       | nobody; no pipeline runs it, because pip-compile reads those files without building. A `pip install` of the directory does |
| shellcheck, Docker, `az`           | what the `ubuntu-24.04` runner image has; **not pinned**                                  | -       | GitHub                                                                                                                     |
| Alpine packages                    | `git` and `openssl` in `docker/certbot/Dockerfile`; **not pinned**                        | -       | nobody; they are as new as the image build                                                                                 |

"there" means the file holds the version and this table does not repeat it, because
no check compares the two. For actions one does: `node scripts/check-supply-chain.mjs`
compares the rows with the workflows, and each hash with the tag on GitHub. When
Renovate updates an action, update its row on the same branch before merging.

**By hand** means nobody is told about a new version. Look at those rows at least
every quarter.

**Versions in two files.** `node scripts/check-versions.mjs` fails when the contract
test packages or ruff differ between GitHub and `.gitlab-ci.yml`, or pip-tools
between its two files. Renovate leaves `.gitlab-ci.yml` alone, so it also leaves
`contracts` alone. A security update of one of its packages still arrives. It stays
red until `.gitlab-ci.yml` has the same version, or a package that needs an exact
version of the updated one has moved too.

**Recompiling the requirements.** `sh scripts/pip-compile.sh <dir>` (Docker only)
compiles on the Python image of `rdf_api/Dockerfile`. The `audit` job does the same
and fails on any difference, so a version edited by hand or a forgotten compile is
refused. pip-compile keeps the hashes of a version it keeps, so a wrong hash is found
by pip instead, when it installs. A new Python minor needs a recompile with
`--upgrade`, pushed onto Renovate's pull request.

**How `nlp_api` moves.** `torch` needs exact versions of some twenty CUDA packages,
so Renovate does not update the lines of its lock files one by one. They have to be
compiled together, and for now that is done by hand (see "Cooldown"). Renovate still
proposes to raise the limits in `pyproject.toml`; that alone does not move the lock
files. Security updates arrive per package, and one of `torch` or a CUDA package
needs a compile on the same branch.

**Azure API versions** in `infra/*.bicep` wait for approval in the Dependency
Dashboard. No check covers them, and `infra/main.json` is compiled by hand.

## Checks

| Check             | Workflow      | Covers                                                                                                                                                                                                    |
| ----------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test`            | `ci.yml`      | Unit and contract tests, linters, shellcheck, the tests of the scripts, and gitleaks over the full history                                                                                                |
| `build`           | `ci.yml`      | Builds and starts all five images; pull requests only                                                                                                                                                     |
| `audit`           | `zizmor.yml`  | zizmor on the workflows, `renovate.json`, npm lock files against `package.json`, npm registry signatures, a recompile of the requirements, their hashes, versions in two files, and the action pins above |
| `lockfile-review` | `zizmor.yml`  | What a pull request changes in the npm lock files of `backend` and `gui`; pull requests only. See "npm dependencies in a pull request"                                                                    |
| `scan`            | `semgrep.yml` | Semgrep Code and Supply Chain, with the policy set on semgrep.dev. On a pull request only new findings count                                                                                              |

Required checks match by job name, so renaming a job means updating the rulesets.
`audit`, `scan` and `lockfile-review` run on every pull request, whatever its base
branch or paths.

Limits:

- For `nlp_api/API_NLP`, `audit` checks that every package has a hash, not the hash
  itself, because that would download several GB. The image build checks it.
- `npm ci` in `audit` runs no install scripts, and the check of the hashes accepts
  wheels only, because pip runs the code of a source distribution even in a dry run.
  Compiling has no such guard: `--only-binary` would end up in the files. It would run
  the code of a package that has no wheel, inside a container that sees only that
  directory. On 24 December 2026 every package had a wheel.
- GitHub gives no secrets to a pull request from a fork, so `scan` fails there. Push
  the branch to this repository instead. `lockfile-review` does work there, but its
  report is in the job summary only, not in a comment.
- `lockfile-review` needs the npm registry and GitHub. When one does not answer, it
  fails; run it again.
- When semgrep.dev is unreachable or the token is revoked, `scan` fails.

## Branch rulesets

None yet (24 December 2026). `acc` and `main` can technically still be pushed to;
that they change through pull requests only is an agreement. The rulesets come once
every check has reported, because a required check that has never reported blocks
every merge. They will require `test`, `build`, `audit`, `scan`, `lockfile-review`
and `requirements-review`; the last does not exist yet.

The repository allows merge commits only. Production depends on that: it takes the
commit to roll out from the merge.

## Cooldown

Renovate offers a version when it has been public for 14 days
(`minimumReleaseAge`). Majors also wait for approval in the Dependency Dashboard,
and `X.0.0` is never offered for npm and PyPI packages. For npm, `lockfile-review` checks
the 14 days in every pull request; "npm dependencies in a pull request" has the ways
through.

Exceptions:

- **Security updates** skip the 14 days and the approval, but not the rule about
  `X.0.0`: a fix published only as an `X.0.0` is never offered. The Dependabot alert
  still shows it; take such a version by hand.
- **`@triply/triplydb` 13.0.0** may be taken, by hand, although it is an `X.0.0`: the
  owner decided so on 24 December 2026.

**Lock-file maintenance** moves the transitive npm packages every Monday, with the
same 14 days. Its pull request opens even when the limit of five open Renovate pull
requests is reached, as security updates do. For Python it is off: Renovate cannot
pass the 14 days on to pip-compile, and nothing refuses a younger version yet. It can
go on when `requirements-review` exists.

Until then, compile `nlp_api/API_NLP` and `contracts` by hand, at least every quarter:
`PIP_UPLOADED_PRIOR_TO=P14D sh scripts/pip-compile.sh <dir> --upgrade`, or
`-P <package>` for one package. The variable applies the 14 days. Never use
`--uploaded-prior-to` instead: that ends up in the header of the file, and Renovate
then stops maintaining it. Nothing yet refuses a younger Python version in a person's
pull request.

## npm dependencies in a pull request

`lockfile-review` compares `backend/package-lock.json` and `gui/package-lock.json` with
the base branch and puts the result in one comment. It fails on:

- a package whose address is not the npm registry's tarball of exactly that name and
  version, or that has no integrity hash. Only a package inside the tarball of another
  one, which lists it in `bundleDependencies`, may be without both;
- another address, hash or `bundleDependencies` for a version that was already there, or
  a hash or `bundleDependencies` of a new version that differs from what the registry
  publishes;
- a link to anything but a directory of the project that the lock file describes, or a
  package with a lock file of its own;
- a third npm lock file, or an `npm-shrinkwrap.json`, anywhere in the repository;
- dependencies in `package.json` that differ from the copy of them in the lock file;
- a direct dependency that `package.json` did not have yet, without a valid entry in the
  register: `backend/dependency-register.json` or `gui/dependency-register.json`;
- a version that this pull request adds or changes and that is younger than 14 days
  (`minReleaseAgeDays` in `lockfile-review.json`);
- a register, `package.json` or lock file it cannot read.

An update of a dependency that was already there needs no entry, also when the register
does not have it. New install scripts, new aliases (a package under another name),
downgrades, changed licences and new packages with a licence that is not in
`lockfile-review.json` are listed for the reviewer and do not fail the check.

**Adding a dependency.** Assess it against the
[dependency criteria](https://github.com/open-regels/linked-data-explorer/blob/acc/docs/dependency-criteria.md)
and add the entry in the same pull request:

```json
{
  "name": "some-package",
  "manifest": "(root)",
  "field": "dependencies",
  "assessed": { "date": "2026-12-24", "version": "1.2.3" },
  "criteria": {
    "maintained": { "holds": true },
    "maintainers": { "holds": true },
    "licence": { "holds": true },
    "releasePolicy": { "holds": true },
    "footprint": { "holds": true },
    "needed": { "holds": true, "why": "What it is for, and why we do not write it ourselves." }
  },
  "outcome": "keep",
  "status": "assessed"
}
```

`needed`, and every criterion that does not hold, needs a `why` of at least 40
characters. The check compares the entry with the npm registry, GitHub and the lock file,
and refuses a criterion that they contradict: write `false` with the reason then. A
deprecated or archived package needs `"outcome": "replace"` and a `followUp` with the
number of an open issue. The major version must be the one in the lock file.

When there is no time to assess first, open an issue for it and use
`"status": "override"` with `"override": { "reason": "...", "issue": 123 }` instead of
`assessed`, `criteria` and `outcome`.

**A security update younger than 14 days.**

1. In a security pull request that Renovate opened itself, there is nothing to do. The
   check lets young versions through and lists them under "Cooldown exceptions". A new
   direct dependency without an entry is a warning there; add the entry afterwards.
2. In any other pull request, open an issue in this repository that says why the update
   cannot wait. It must be an issue, not a pull request, and stay open until the merge.
3. Add one line per young version to `cooldownOverrides` in the register of the same
   component, on the branch of the pull request. The comment lists the versions.

   ```json
   { "package": "some-package", "version": "1.2.4", "reason": "Fixes <advisory>", "issue": 123 }
   ```

4. Once the versions are 14 days old, remove the lines and close the issue.

The promotion pull request from `acc` to `main` is one of the "other" pull requests. If
`acc` has a version younger than 14 days, wait with the promotion, or do steps 2 and 3 on
`acc` first. A new direct dependency that passed with a warning in a security pull request
by Renovate blocks the promotion until its register entry is on `acc`.

If the version is not urgent, wait and run the check again: it counts the days at the
moment it runs.

## Accepted advisories

None. There are known advisories in the npm and Python packages; they are fixed in
pull requests of their own. What cannot be fixed gets a row here.

| Package | Advisory | Decision and date | Reason | Revisit when |
| ------- | -------- | ----------------- | ------ | ------------ |

A Semgrep finding that is a verified false positive gets the reason and
`nosemgrep: <full rule id>` in the code, directly above the line, and no row here.
An accepted risk does get a row.

## Open items

- **GitLab is outside this regime.** `.gitlab-ci.yml` runs on `docker:latest`,
  `docker:dind` and `node:24`, which float, and its other images have no digest. It
  installs ruff and the contract test packages without hashes; the `rdf_api` and
  `nlp_api` tests do check them, because their files have them. It also pushes images
  tagged `latest` to the same registry. The GitHub workflows neither push nor roll
  out `latest`; `./deploy.sh` uses it unless given `IMAGE_TAG`.
- **Empty registers.** The registers of assessed dependencies that `lockfile-review`
  reads are empty: the direct dependencies of `backend` and `gui` on 24 December 2026
  have not been assessed, and neither have those of the Python services. Their registers
  come with `requirements-review`.
- **`[CLS]` as an entity.** `nlp_api/API_NLP/labeling.py` drops the model's special
  tokens `[CLS]` and `[SEP]` only when they have the label `O`. When the model gives
  `[CLS]` another label, the API returns it as an entity.
- **Semgrep findings to decide on**, from the first scan (24 December 2026): the
  `nginx` and certbot images run as root, `docker-compose.yml` publishes its ports on
  every network interface of a developer's machine, and `python app.py` in `nlp_api`
  listens on all interfaces too.
