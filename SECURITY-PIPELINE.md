# Pipeline supply-chain posture

Policy: nothing a pipeline downloads or runs may float. Use a commit hash, digest,
package hash or exact version wherever one exists. "Could not run" is a failed
check, never a clean one. The regime is that of `open-regels/lvg` (npm) and
`open-regels/cprmv` (Python). `acc` is the integration branch and what acceptance
runs; `main` is what production runs.

GitHub (`open-regels/norm-editor`) checks and deploys everything. GitLab runs no
pipeline; see "Open items".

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
| Branch rulesets                                        | active on `acc` and `main`, since 24 December 2026; see "Branch rulesets"          |

To check the first ones:
`gh api repos/open-regels/norm-editor --jq '{default_branch, security_and_analysis}'`.

## Pinned

| Dependency                         | Pin                                                                                       | Version | Maintained by                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| `actions/checkout`                 | `3d3c42e5aac5ba805825da76410c181273ba90b1`                                                | v7.0.1  | Renovate                                                                                                                   |
| `actions/setup-node`               | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`                                                | v7.2.0  | Renovate                                                                                                                   |
| `actions/setup-python`             | `6d4fd22b20465ccc0f7354476588e8df7c9ca0e0`                                                | v7.1.0  | Renovate                                                                                                                   |
| `actions/upload-artifact`          | `cf430e030ddbb5b0abf93d22962f4752f3646cd9`                                                | v7.0.2  | Renovate                                                                                                                   |
| `azure/login`                      | `a641126d1b8aa4d1fa005f4f92df94a3a4c4c906`                                                | v3.1.0  | Renovate                                                                                                                   |
| `zizmorcore/zizmor-action`         | `1b4550e929643b8b26a62303c6bd64814271a4f1`                                                | v0.9.2  | Renovate                                                                                                                   |
| Base images                        | tag and digest in every Dockerfile and `docker-compose.yml`                               | there   | Renovate, one pull request for all                                                                                         |
| Node.js in the workflows           | `NODE_VERSION` at the top of a workflow, `node-version` in `deploy-production.yml`        | there   | Renovate, with the Node image                                                                                              |
| Python in the workflows            | `PYTHON_VERSION` at the top of a workflow                                                 | there   | Renovate, with the Python image                                                                                            |
| npm packages                       | `backend/package-lock.json`, `gui/package-lock.json`: exact versions and integrity hashes | there   | Renovate                                                                                                                   |
| Python packages, `rdf_api`         | `requirements.txt` and `requirements-dev.txt`: exact versions and hashes                  | there   | Renovate                                                                                                                   |
| Python packages, `nlp_api/API_NLP` | the same                                                                                  | there   | **by hand**; Renovate for security updates only (see below)                                                                |
| pm2                                | `npm i -g` in `backend/Dockerfile`; its own dependencies float                            | there   | Renovate (custom manager)                                                                                                  |
| certbot Azure plugin               | commit in `docker/certbot/Dockerfile`; its own dependencies float                         | there   | Renovate (custom manager), follows the plugin's `main`                                                                     |
| pip-tools                          | `scripts/pip-compile.sh` and `constraints` in `renovate.json`; its own dependencies float | there   | Renovate (custom manager), both files in one pull request                                                                  |
| cyclonedx-bom                      | `sbom.yml` and `scripts/write-sbom.py`; no hash, its own dependencies float               | there   | Renovate (custom manager), both files in one pull request                                                                  |
| zizmor                             | `version` in `zizmor.yml`; the action runs it by digest                                   | 1.29.0  | **by hand**, after the action, which knows only the versions of its time                                                   |
| Renovate config validator          | `npx` in `zizmor.yml`; its own dependencies float                                         | 44.50.3 | **by hand**                                                                                                                |
| semgrep                            | `pip install` in `semgrep.yml`; no hash, its own dependencies float                       | 1.176.1 | **by hand**                                                                                                                |
| gitleaks                           | tag and digest in `ci.yml`                                                                | there   | Renovate (custom manager), tag and digest together                                                                         |
| ruff                               | `pip install` in `ci.yml`; no hash, it has no dependencies                                | there   | Renovate (custom manager); a new version can need `ruff format .` on the same pull request                                 |
| pip-audit                          | `pip install` in `dependency-audit.yml`; no hash, its own dependencies float              | there   | Renovate (custom manager)                                                                                                  |
| Python packages, `contracts`       | `requirements.in`, four exact versions; `requirements.txt`, with hashes                   | there   | **by hand**; Renovate for security updates only (see below)                                                                |
| setuptools                         | `>=61` in the `pyproject.toml` of `rdf_api` and `nlp_api/API_NLP`; **not pinned**         | -       | nobody; no pipeline runs it, because pip-compile reads those files without building. A `pip install` of the directory does |
| shellcheck, Docker, `az`           | what the `ubuntu-24.04` runner image has; **not pinned**                                  | -       | GitHub                                                                                                                     |
| Alpine packages                    | `git` and `openssl` in `docker/certbot/Dockerfile`; **not pinned**                        | -       | nobody; they are as new as the image build                                                                                 |

"there" means the file holds the version and this table does not repeat it, because
no check compares the two. For actions one does: `node scripts/check-supply-chain.mjs`
compares the rows with the workflows, and each hash with the tag on GitHub. When
Renovate updates an action, update its row on the same branch before merging.

**By hand** means nobody is told about a new version. Look at those rows at least
every quarter.

**Versions in two files.** `node scripts/check-versions.mjs` fails when the version of
pip-tools or cyclonedx-bom differs between its two files.

**Recompiling the requirements.** `sh scripts/pip-compile.sh <dir>` (Docker only)
compiles on the Python image of `rdf_api/Dockerfile`. The `audit` job does the same
and fails on any difference, so a version edited by hand or a forgotten compile is
refused. pip-compile keeps the hashes of a version it keeps, so a wrong hash is found
by `requirements-review` instead, and by pip when it installs. A new Python minor needs
a recompile with `--upgrade`, pushed onto Renovate's pull request. `TARGET_MINOR` and
`TARGET_GLIBC` in `scripts/pypi_evidence.py` describe the image too and change with it; a
test compares the first with the Dockerfiles.

**How `nlp_api` moves.** `torch` needs exact versions of some twenty CUDA packages,
so Renovate does not update the lines of its lock files one by one. They have to be
compiled together, and that is done by hand (see "Cooldown"). Renovate still
proposes to raise the limits in `pyproject.toml`; that alone does not move the lock
files. Security updates arrive per package, and one of `torch` or a CUDA package
needs a compile on the same branch.

**How `contracts` moves.** By hand too, all packages together (see "Cooldown"). Some
need the exact version of another, as `pydantic` does of `pydantic-core`, so they
cannot move one by one, and Renovate cannot pass the 14 days on to pip-compile. Security
updates arrive per package. One stays red while another package needs the old version;
compile on the same branch then.

**Azure API versions** in `infra/*.bicep` wait for approval in the Dependency
Dashboard. No check covers them, and `infra/main.json` is compiled by hand.

## Checks

| Check                 | Workflow      | Covers                                                                                                                                                                                                    |
| --------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test`                | `ci.yml`      | Unit and contract tests, linters, shellcheck, the tests of the scripts, and gitleaks over the full history                                                                                                |
| `build`               | `ci.yml`      | Builds and starts all five images; pull requests only                                                                                                                                                     |
| `release-sbom`        | `sbom.yml`    | The SBOMs of the released components. Not a required check. See "SBOMs"                                                                                                                                   |
| `audit`               | `zizmor.yml`  | zizmor on the workflows, `renovate.json`, npm lock files against `package.json`, npm registry signatures, a recompile of the requirements, their hashes, versions in two files, and the action pins above |
| `lockfile-review`     | `zizmor.yml`  | What a pull request changes in the npm lock files of `backend` and `gui`; pull requests only. See "npm dependencies in a pull request"                                                                    |
| `requirements-review` | `zizmor.yml`  | What a pull request changes in the Python requirements of `rdf_api`, `nlp_api/API_NLP` and `contracts`; pull requests only. See "Python dependencies in a pull request"                                   |
| `scan`                | `semgrep.yml` | Semgrep Code and Supply Chain, with the policy set on semgrep.dev. On a pull request only new findings count                                                                                              |
| `dependency-audit`    | `dependency-audit.yml` | The packages of `acc` and `main` against the known advisories, every day. Opens an issue; not a required check. See "When the audit issue appears"                                                        |
| `dependency-review`   | `dependency-review.yml` | Whether every direct dependency is still maintained, on the second day of each quarter. Opens an issue; not a required check                                                                              |

Required checks match by job name, so renaming a job means updating the rulesets.
`audit`, `scan`, `lockfile-review` and `requirements-review` run on every pull request,
whatever its base branch or paths.

Limits:

- For `nlp_api/API_NLP`, `audit` checks that every package has a hash, not the hash
  itself, because that would download several GB. The image build checks it, and
  `requirements-review` compares the hashes that a pull request changes with PyPI.
- `npm ci` in `audit` runs no install scripts, and the check of the hashes accepts
  wheels only, because pip runs the code of a source distribution even in a dry run.
  Compiling has no such guard: `--only-binary` would end up in the files. It would run
  the code of a package that has no wheel, inside a container that sees only that
  directory. On 24 December 2026 every package had a wheel.
- GitHub gives no secrets to a pull request from a fork, so `scan` fails there. Push
  the branch to this repository instead. `lockfile-review` and `requirements-review` do
  work there, but their reports are in the job summary only, not in a comment.
- `lockfile-review` needs the npm registry and GitHub, `requirements-review` PyPI and
  GitHub. When one does not answer, the check fails; run it again.
- When semgrep.dev is unreachable or the token is revoked, `scan` fails.

## Branch rulesets

Two are active since 24 December 2026: "acc supply-chain gate" on `acc` and "main
promotion gate" on `main`. They have the same rules, except for two required checks, and
nobody is exempt:

- the branch changes only through a pull request, merged with a merge commit. No
  approval is required;
- the branch cannot be deleted or force-pushed;
- `test`, `build`, `audit` and `scan` must have succeeded, reported by GitHub Actions.

On `acc`, `lockfile-review` and `requirements-review` are required as well. On `main` they
are not yet (24 December 2026), so look at them before merging a promotion.

`.github/rulesets/acc.json` and `main.json` are the record of what the rulesets should
be. Nothing applies them by itself: change the file through a pull request, and then an
admin applies it. The id of `acc` is 30440557, that of `main` 30440558.

```bash
gh api -X PUT repos/open-regels/norm-editor/rulesets/30440557 --input .github/rulesets/acc.json
gh api repos/open-regels/norm-editor/rules/branches/acc      # what is active now
```

A check can be required only after it has reported on a pull request into that branch: one
that never reports blocks every merge. For the same reason merges stop when semgrep.dev is
unreachable or its token is revoked, until that is solved or an admin changes the rules.

**Proof that they block a bad change.** On 24 December 2026 pull request #37, into `acc`,
broke one backend test and unpinned one action. The required checks `test` and `audit`
failed, GitHub reported the pull request as blocked, and it was closed without merging.

The repository allows merge commits only. Production depends on that: it takes the
commit to roll out from the merge.

## SBOMs

`docs/sbom/` has a list of the packages in `gui`, `backend`, `rdf-api` and `nlp-api`, in
CycloneDX: one file for every released version, `<component>-<version>.cdx.json`, with the
version in `versions.json`. When an advisory is published later, they show which released
versions had the package. The first four describe `acc` on 24 December 2026. The same
version numbers were in use before, with older packages; those have no SBOM. So the first
release bumps all four components, because one number must not stand for two sets of
packages (README.md, "Cutting a release").

The release pull request writes them (README.md, "Cutting a release"). `release-sbom`
checks them:

- on every pull request that starts it, a file that is already on `main` must stay as it
  is: not changed, renamed or deleted. That version is released;
- on a pull request into `acc`, a file that the pull request changes must match the lock
  file or `requirements.txt` exactly, and every version in `versions.json` must have a
  file;
- on a pull request into `main` and after its merge, every version must have a file. When
  the packages have changed since it was written, that is a warning. After the merge
  the files of the current versions, as they are in git, are also kept as an artifact of
  the run, for 90 days.

A pull request that only updates packages, as Renovate's do, does not touch the SBOMs and
does not start the check. The files describe released versions, not the current state of
`acc`. The check does not stop the deploy to production, which starts at the same merge,
so look at it before merging a promotion.

The files are the same whoever writes them: no time, serial number or path, and
everything sorted. The check ignores which version of npm or cyclonedx-bom wrote them.

What they do not list:

- the base images with their system packages, `pm2` in the `backend` image, and the
  `nginx` component, which has no packages of its own;
- development dependencies. For `gui` those include the tools that build the page;
- for `rdf-api` and `nlp-api`, the licences, and which package needs which.

## Cooldown

Renovate offers a version when it has been public for 14 days
(`minimumReleaseAge`). Majors also wait for approval in the Dependency Dashboard,
and `X.0.0` is never offered for npm and PyPI packages. In every pull request,
`lockfile-review` checks the 14 days for npm and `requirements-review` for Python; "npm
dependencies in a pull request" has the ways through, which are the same for both.

Exceptions:

- **Security updates** skip the 14 days and the approval, but not the rule about
  `X.0.0`: a fix published only as an `X.0.0` is never offered. The Dependabot alert
  still shows it; take such a version by hand.
- **`@triply/triplydb` 13.0.0** was taken by hand, although it is an `X.0.0`: the owner
  decided so on 24 December 2026, because 9.3.2 brought `undici` 5 and `@fastify/busboy`,
  which have high advisories. It needs no rule in `renovate.json`: Renovate leaves the
  installed version alone and offers the versions after it.

**Lock-file maintenance** moves the transitive npm packages every Monday, with the
same 14 days. Its pull request opens even when the limit of five open Renovate pull
requests is reached, as security updates do. For Python it is off, and stays off:
Renovate cannot pass the 14 days on to pip-compile, which then takes the newest versions
however young, and `requirements-review` refuses those. On 24 December 2026 that would
have been two packages of `rdf_api`, nine of `nlp_api/API_NLP` and one of `contracts`.

So compile `nlp_api/API_NLP` and `contracts` by hand, at least every quarter:

1. For `contracts`, raise the four versions in `requirements.in` to versions that are at
   least 14 days old.
2. Run `PIP_UPLOADED_PRIOR_TO=P14D sh scripts/pip-compile.sh <dir> --upgrade`, or
   `-P <package>` instead of `--upgrade` for one package. The variable applies the 14
   days. Never use `--uploaded-prior-to` instead: that ends up in the header of the file,
   and Renovate then stops maintaining it.
3. Open a pull request. `requirements-review` lists what moved.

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
- a `package.json`, lock file or register that is not a regular file in git, but a
  symbolic link for example;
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

## Python dependencies in a pull request

`requirements-review` compares the requirements of `rdf_api`, `nlp_api/API_NLP` and
`contracts` with the base branch and puts the result in one comment. A component is
compared when its `pyproject.toml`, `requirements.in`, compiled files or register
changed. The check fails on:

- a line in a compiled file that pip-compile does not write for a package from PyPI: an
  option such as `--index-url` or `--no-binary`, another file (`-r`, `-c`), a URL or path,
  a version that is not exact, a package without a sha256 hash, or a package that is
  there twice;
- a compiled file or `requirements.in` that is not plain ASCII text, has a control
  character or declares an encoding; a `pyproject.toml` that is not plain UTF-8 text;
- a hash that PyPI does not have for exactly that name and version;
- a package without the hash of a wheel that fits the image while PyPI has such a wheel.
  pip would then build the package from source, which runs its code;
- a version without any wheel that fits the image, for the same reason, unless the
  register has an exception for it (see below);
- a dependency in `pyproject.toml` or `requirements.in` that the compiled file does not
  have, or that is not a name with version limits. pip-compile leaves out a dependency
  whose environment marker is false on Linux, such as `sys_platform == "win32"`; remove
  that dependency, because the image never installs it;
- settings for pip-compile: `[tool.pip-tools]` in `pyproject.toml`. The options are in
  `scripts/pip-compile.sh`. The same goes for a `pyproject.toml` that leaves the project
  name or the dependencies to its build backend;
- a direct dependency that was not there yet, without a valid entry in
  `dependency-register.json` of that component;
- a version that this pull request adds or changes and that is younger than 14 days. The
  newest file that fits the image counts, because files can be added to a version later;
- another file with the usual name of one for Python dependencies, such as `setup.cfg`
  or a second `requirements.txt`, or for the settings of pip or pip-tools, such as
  `.pip-tools.toml` or `pip.conf`, anywhere in the repository;
- a reviewed file that is not a regular file in git, but a symbolic link for example;
- a register or requirements file it cannot read, or one that is cut off.

The rules about hashes, wheels and the 14 days apply to the packages that the pull
request adds or changes, the others to the whole file. A package in a compiled file that
nothing asks for is found by `audit`, which recompiles.

An update of a dependency that was already there needs no entry. Downgrades, new packages
without a licence on the list in `lockfile-review.json`, withdrawn (yanked) versions and
environment markers are listed for the reviewer and do not fail the check.

**Adding a dependency.** Add it to `pyproject.toml` or `requirements.in`, compile with
`PIP_UPLOADED_PRIOR_TO=P14D sh scripts/pip-compile.sh <dir>`, and add an entry to the
register. It has the form shown for npm above, with these differences:

- `manifest` is the group: `runtime` for `[project.dependencies]`, the name of the extra
  (`dev`) for an optional one, or `requirements.in`. `field` is not used;
- `licence`, an SPDX expression, is needed when PyPI does not give one;
- `repository`, as `owner/name` on GitHub, is needed when PyPI does not name one. When
  there is none, use `null` with a `repositoryWhy` of at least 40 characters;
- no two `why` texts in one entry may be the same;
- a version withdrawn from PyPI, a project that is not active there and an archived
  repository need `"outcome": "replace"` and a `followUp`.

**A security update younger than 14 days** goes as described for npm, with
`cooldownOverrides` in the register of the component. Nothing excuses a wrong hash.

**A version without a wheel for the image.** Installing it runs the build code of the
package, also in the image build. Look for another version or package first. If there is
none, read that code, open an issue that says why it is acceptable, and add a line to
`sourceOverrides` in the register of the component:

```json
{ "package": "some-package", "version": "1.2.4", "reason": "Only published as source; build code read", "issue": 123 }
```

The issue must stay open until the version is on `main`, because the promotion is checked
too. Security pull requests by Renovate also need this line. The step "Every requirement
is hashed" in `audit` accepts wheels only and stays red for `rdf_api` and `contracts`, so
there such a version also needs a change of that step.

## When the audit issue appears

`dependency-audit` runs every day on `acc` and `main`, because a new advisory can be about
code that has not changed. It fails on:

- a high or critical advisory in the npm packages that are shipped, of `backend` and
  `gui`. Lower ones, and those in development packages only, are listed;
- any advisory in the Python packages that are shipped: those in `requirements.txt` of
  `rdf_api` and `nlp_api/API_NLP`, which the images install. pip-audit reports no severity,
  so there is no lower limit. Those in `requirements-dev.txt` only, and in `contracts`, which
  only the tests use, are listed;
- an audit that could not run, for example because a registry did not answer.

It then opens the issue "Daily dependency audit: failing advisory", or updates the one that
is open. A comment appears when the findings changed. The issue closes when nothing fails
any more; closed by hand, it comes back the next day.

1. The list at the top of the issue says which branch and component it is about.
2. **"could not be audited"**: run the workflow "Dependency audit" again on `acc`. When that
   does not help, the job log has the reason.
3. **A version with a fix exists**: look for a security pull request by Renovate first.
   Otherwise update the package on a branch: with npm in the component, or with
   `sh scripts/pip-compile.sh <dir> -P <package>`. For a version younger than 14 days, see "A
   security update younger than 14 days".
4. **There is no fix, or it cannot be used yet**: replace the package, or accept the
   advisory. To accept it, add its id with the reason to `scripts/npm-audit-accepted.txt` or
   `scripts/pip-audit-accepted.txt`, and a row to the table below. It is still reported then,
   but does not fail; another advisory in the same package does. When no audited package has
   it any more, the summary of the run says so: remove the line and the row.
5. **Only `main` fails**: `acc` does not have the advisory any more, and the next promotion
   brings that to production.

`main` is not audited before the first promotion from `acc`, and every run says so. It does
not have the audit or the hashed requirements yet, and that promotion replaces its packages.
From then on it is audited like `acc`.

## Accepted advisories

None. On 24 December 2026, with version 13 of the TriplyDB client, the audit found no known
advisory in the npm packages that are shipped, nor in any Python package. It did find some
in npm development packages of `backend` and `gui`, high ones among them; the summary of each
run lists them. This says nothing about `main`. What cannot be fixed gets a row here, and a
line in `scripts/npm-audit-accepted.txt` or `scripts/pip-audit-accepted.txt`.

| Package | Advisory | Decision and date | Reason | Revisit when |
| ------- | -------- | ----------------- | ------ | ------------ |

A Semgrep finding that is a verified false positive gets the reason and
`nosemgrep: <full rule id>` in the code, directly above the line, and no row here.
An accepted risk does get a row.

## Open items

- **Audit of `main`.** After the first promotion from `acc`, remove the block in
  `dependency-audit.yml` that leaves `main` out until then.
- **GitLab becomes a mirror without a pipeline.** CI/CD is off in the GitLab project since
  24 December 2026, and `acc` no longer has a `.gitlab-ci.yml`; `main` has one until the
  first promotion from `acc`. The mirror is updated by hand as the last step of a release
  (README.md, "Cutting a release"). Until the first one GitLab is behind GitHub.
- **Old `latest` images.** The registry still has images tagged `latest`. The GitLab
  pipeline pushed them, last on 14 December 2026, and no workflow here pushes or rolls
  out that tag, so they only get older. Never deploy them: give `./deploy.sh` an
  `IMAGE_TAG` with the full commit sha of images that a workflow pushed.
- **Empty registers.** The registers of assessed dependencies that `lockfile-review`
  and `requirements-review` read are empty: the direct dependencies of `backend`, `gui`,
  `rdf_api`, `nlp_api/API_NLP` and `contracts` on 24 December 2026 have not been
  assessed.
- **`[CLS]` as an entity.** `nlp_api/API_NLP/labeling.py` drops the model's special
  tokens `[CLS]` and `[SEP]` only when they have the label `O`. When the model gives
  `[CLS]` another label, the API returns it as an entity.
- **Semgrep findings to decide on**, from the first scan (24 December 2026): the
  `nginx` and certbot images run as root, `docker-compose.yml` publishes its ports on
  every network interface of a developer's machine, and `python app.py` in `nlp_api`
  listens on all interfaces too.
