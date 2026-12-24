# CI regime for the Norm Editor: design

Date: 24 December 2026. Status: approved by the owner on 24 December 2026.

Items marked **(call)** were proposed while writing and approved with the design.
The owner decided three things beforehand: the `acc` + `main` branch model,
GitLab's later role (section 1) and the timing of the token rotation (section 12).

## 1. Intent

Bring `open-regels/norm-editor` under the pipeline regime that `ttl-editor`,
`linked-data-explorer`, `ronl-business-api`, `pa`, `lvg` and `cprmv` share,
built to fit this repository instead of copied whole.

The regime in one sentence: nothing a pipeline downloads or runs may float,
nothing reaches `acc` or `main` except through a pull request whose checks
pass, and advisories and abandoned packages are reported on a clock.

**Goals**

- Every pull request runs the tests, lint, image builds and supply-chain checks.
- `acc` deploys acceptance; a promotion pull request to `main` deploys
  production with the images acceptance ran.
- Actions, base images, tools and Python packages are pinned by hash or digest,
  and Renovate keeps them current.
- Daily dependency audit, quarterly dependency review, SBOM per release.
- The posture is written down in `SECURITY-PIPELINE.md`.

**Non-goals**

- Publishing images to GHCR, with attestations. Nobody runs the Norm Editor
  from published images today; `linked-data-explorer`'s `images.yml` is the
  model if that changes.
- End-to-end browser tests, coverage floors, a repository-wide Prettier run.
- Changing the infrastructure in `infra/`, `deploy.sh` or the App Gateway.
- Reducing the size of the NLP image (CUDA wheels).
- Retiring the GitLab pipeline. The owner decided on 24 December 2026 that GitLab
  becomes a mirror without a pipeline, but not yet. Until then:
  - `.gitlab-ci.yml` stays, and must keep working with the changes made here;
  - nothing is pushed to GitLab;
  - work merged on GitLab in the meantime reaches GitHub through a pull request
    into `acc`;
  - GitLab pushes images to the same registry under the same `:<sha>` names, so a
    commit built on both sides would overwrite the image acceptance ran. That
    cannot happen while new `acc` commits are not pushed to GitLab. The pipeline
    must therefore go before the first sync.

**Anti-goals**

- A required check that can fail to report, which blocks every merge.
- A gate that reads "could not run" as "clean".
- Production running an image that acceptance never ran.

## 2. Current state

- One branch, `main`. No rulesets. No checks run on pull requests.
- `deploy-acceptance.yml` tests, builds five images tagged with the commit sha
  and rolls them out on a push to `main`. `deploy-production.yml` is started by
  hand with a sha. It has never run.
- All five acceptance runs failed. The latest fails at Azure login:
  `AADSTS70025`, the client `norm-editor-acc` has no federated credential. The
  certificate renewals of 9 and 16 November failed the same way, in one of them for
  `norm-editor-prod` too. Both are user-assigned managed identities, in
  `regels-acceptance-rg` and `regels-production-rg`.
- Both sites' certificates expire on 17 February 2027. Renewal starts inside the
  last 30 days, so from the run of 18 January it fails until the credentials exist.
- Both environments run every image as `:latest`, on revisions of 4 December that
  GitHub did not deploy. Which build that is cannot be read from the tag, and a new
  `latest` from GitLab can reach either environment outside this regime.
- `lint_node`, `lint_python`, `test_contracts`, the full `nlp_api` tests and
  `secret_scan` exist only in `.gitlab-ci.yml`.
- Local check on 24 December 2026 of `bc3dad4`: lint and tests of `backend` and
  `gui`, ruff, `contracts` and `nlp_api` `test_labeling.py` pass.
  `nlp_api` `test_app.py` was not run. `rdf_api` has 2 failures of 173 on
  Windows (`WrapTest::test_15`, `test_17`), in isolation too; the same commit
  passed on GitHub's Linux runner on 4 December. Cause unknown.
- Shipped advisories: npm reports 1 critical and 10 high packages in each of
  `backend` and `gui`. pip-audit reports `werkzeug` in both Python services,
  and `filelock`, `transformers` and `setuptools` in `nlp_api`.
- Python requirements are pinned without hashes. Base images are unpinned by
  digest; `nginx:alpine` and `certbot/certbot:latest` float, and the certbot
  image installs a plugin from an unpinned git URL. `pm2` is unversioned.
- `SEMGREP_APP_TOKEN` is set. Dependabot alerts, secret scanning and push
  protection are off. The labels `security`, `ci` and `dependencies` are absent.
- Renovate's onboarding pull request (#2) is open.
- GitLab (`regels/editor`, remote `gitlab` since 24 December 2026) has the same
  files on `main` but 4 more commits, merges included, the last of 14 December.
  GitHub has none that GitLab lacks. GitLab also holds the release tags
  `2026.07.0` and `2026.07.1`; GitHub has no tags, so a changelog generated
  there puts everything under "Unreleased".

## 3. Approaches

| | Approach | Trade-off |
| --- | --- | --- |
| **A, chosen by the owner** | `acc` + `main`, like the siblings | New default branch and reworked deploy triggers; the shared rulesets, audits and housekeeping apply unchanged |
| B | `main` only, production by hand | Less change, but every shared part needs a variant for this repository |

For the check scripts **(call)**: copy the siblings' scripts, with the source
commit recorded in each header, as the siblings do among themselves. A shared
action repository would remove the copies, but it is a change to all seven
repositories and does not belong here. npm scripts come from `lvg` (it already
handles two lockfiles); Python scripts come from `cprmv`.

## 4. Branches and deployment

`acc` is created from GitLab's `main` (`950bbb1`) **(call)** and becomes the
default branch. Its files equal GitHub's `main`, and it contains both histories, so
GitLab can follow by fast-forward afterwards. Feature branches
and Renovate target `acc`. `main` receives promotions from `acc` only.

```
feature ──PR──> acc ──push──> build, push images :<sha>, roll acceptance
                 │
                 └──promotion PR──> main ──push──> roll production to acc's <sha>
```

### Acceptance

`ci.yml` replaces `deploy-acceptance.yml`. On a push to `acc`, after `test`,
its `deploy` job does what the current one does: build the five images tagged
with the full sha, push to the registry, `scripts/roll-images.sh`, smoke test
through the App Gateway. The GitHub environment stays `acceptance`. Deploys
queue and are never cancelled halfway.

### Production

`deploy-production.yml` runs on a push to `main`, and by hand with a sha for a
rollback. It builds nothing.

On a push the merge commit has no images of its own; the promoted commit is its
second parent. The job works out `sha=HEAD^2` and refuses unless all hold:

1. the push is a merge commit, and `HEAD^2` is an ancestor of `origin/acc`;
2. the trees of `HEAD` and `HEAD^2` are identical, so `main` holds nothing that
   acceptance did not run;
3. a `ci.yml` push run for that sha on `acc` succeeded, deploy job included
   (`actions: read`);
4. all five images exist (`roll-images.sh` already checks this).

If acceptance is still deploying, check 3 fails with that message and the job is
re-run later. A manual run is the rollback: it accepts only a full sha on
`main`'s history and needs check 4 only **(call)**.

**Rollback of the first promotion (call).** Production's current images carry no
usable sha tag. Just before the first promotion, the digests production runs are
recorded and tagged `pre-regime` in the registry, for all five images. Going back is
`scripts/roll-images.sh regels-production-rg pre-regime`, by hand.

The promotion pull request is the approval **(call)**: no required reviewers on
the `production` environment, because `renew-certificate.yml` uses the same
environment and its schedule would then wait for a person.

### Certificate renewal

Schedules run on the default branch, so `renew-certificate.yml` will run from
`acc`. If deployment-branch rules are set, `acceptance` allows `acc`, and
`production` allows `main` and `acc`.

## 5. Checks

| Check | Workflow | Covers | Required |
| --- | --- | --- | --- |
| `test` | `ci.yml` | see below | `acc`, `main` |
| `build` | `ci.yml` | all five images build and start | `acc`, `main` |
| `audit` | `zizmor.yml` | zizmor, Renovate config, lockfiles match manifests, Python requirements recompile without drift and are hashed, pin truth and register agreement | `acc`, `main` |
| `lockfile-review` | `zizmor.yml` | npm lockfile diff and dependency gate for `backend` and `gui` | `acc`, `main` |
| `requirements-review` | `zizmor.yml` | the same for `rdf_api` and `nlp_api/API_NLP` | `acc`, `main` |
| `scan` | `semgrep.yml` | Semgrep Code and Supply Chain | `acc`, `main` |
| `dependency-audit` | `dependency-audit.yml` | daily, `acc` and `main`, npm and pip | no |
| `dependency-review` | `dependency-review.yml` | quarterly evidence, one issue | no |
| `release-sbom` | `sbom.yml` | SBOM per component on a promotion | no |

Workflows that carry a required check have no `paths` filter on `pull_request`.

**`test`** is one aggregate job that needs the jobs below, runs with
`if: always()` and passes only when every one succeeded. One stable name in the
ruleset then covers a set of jobs that can change:

- `backend`, `gui`: `npm ci`, lint, tests;
- `rdf_api`: install with `--require-hashes`, tests;
- `nlp_api`: `test_labeling.py`; `contracts`; ruff check and format;
- shellcheck over `*.sh` and `.githooks/*`;
- gitleaks over the full history. It blocks **(call)**; on GitLab it was
  allowed to fail.

**`build`** is an aggregate in the same way, over a matrix of the five images.
Each is started and probed. The NLP image also runs `test_app.py` inside the
built image, where torch is already installed; this closes the gap that GitHub
never ran it. That image is several GB and has never been built on a GitHub
runner: the first pull request must measure disk and time. If it does not fit,
free runner disk space first; if that fails too, stop and bring it to the owner.

**Dependency gates.** Both use the 14-day cooldown and the siblings' rules. Each
of the four components gets a `dependency-register.json`. The licence
allow-lists start from the siblings'. The gates judge new direct dependencies
only, so the registers start empty **(call)**; assessing the roughly 60 existing
ones is follow-up work.

**Daily audit.** npm fails on a high or critical shipped advisory; Python fails
on any shipped advisory, as pip-audit reports no severity. It maintains one
tracking issue.

## 6. Pinning

- Every base image by digest, in all six Dockerfiles, `gui/Dockerfile.dev` and
  `docker-compose.yml`. `nginx:alpine` becomes the version `gui` already uses.
- `pm2` gets an exact version. The certbot Azure plugin is pinned to a commit.
- `rdf_api` and `nlp_api/API_NLP`: requirements compiled on Linux with Python
  3.14 and `--generate-hashes`, dev constrained by runtime, following `cprmv`'s
  `pip-compile.sh`. The Dockerfiles install with `--require-hashes`.
- `renovate.json` targets `acc`: 14-day cooldown, security updates bypass it,
  majors wait for Dashboard approval, no `X.0.0`, one group per component, weekly
  lock-file maintenance. It closes #2.

## 7. Existing advisories

Fixed before the audit is trusted, in pull requests of their own:

1. everything a semver-compatible update fixes, in all four components;
2. `@triply/triplydb` 9 to 13, which npm names as the fix for `undici` and
   `@fastify/busboy`. It is a major update of the client that reads and writes
   the knowledge graph, so the owner tests it on acceptance.

Versions younger than 14 days need a `cooldownOverrides` entry citing an open
issue, like any other. Whatever cannot be fixed is recorded as accepted, with a
reason.

## 8. Changelog and releases

`.githooks/pre-commit` rewrites and stages `gui/public/changelog.json` on every
commit. With pull requests, any two open branches then conflict on that file,
and Renovate's commits never update it. **(call)** Stop committing it: remove
the file and the two hooks that write it, ignore it in git, and generate it
where the GUI image is built (`ci.yml` will; `deploy.sh` does not build). `commit-msg` and
`pre-push` stay. Without the file the changelog screen shows its existing load
error, so the README tells developers how to generate it.

**Release names (call).** The generator names releases after git tags, and the
changelog is baked into the image when `acc` builds, so a tag made at promotion
never shows in production. A release pull request into `acc` therefore writes the
release name to a `RELEASE` file; the generator uses it for the commits after the
newest tag, unless that tag already exists. After the promotion the promoted `acc`
commit is tagged with the same name. Names follow the README: `YYYY.MM.patch`.
The live changelog lists `2026.12.04` and `2026.09.15`, whose tags are on neither
remote; they are recovered if a colleague still has them, and otherwise those
commits fall under the first new release.

`scripts/update-revision.sh --build` calls `build_for_amd64.sh`, which is not in the
repository. The option is removed **(call)**.

Component versions stay in `versions.json`. SBOMs are named after them:
`docs/sbom/<component>-<version>.cdx.json` for `gui`, `backend`, `rdf-api` and
`nlp-api`. A promotion fails `release-sbom` when a file is missing and warns
when it has drifted. The README's release steps, which push to `main`, are
rewritten for pull requests.

## 9. Settings outside the repository

A file in a diff changes none of these. Each needs the owner, or the owner's
go-ahead at that moment.

| Setting | Who |
| --- | --- |
| Federated credentials for both environments (see below) | owner, Azure |
| Create `acc`, make it the default branch | go-ahead |
| Copy the tags `2026.07.0` and `2026.07.1` from GitLab to GitHub | go-ahead |
| Labels `security`, `ci`, `dependencies` | go-ahead |
| Dependabot alerts on (security updates stay off), secret scanning, push protection | go-ahead |
| Renovate app access | already there: it opened #2 |
| Rulesets from `.github/rulesets/{acc,main}.json` | go-ahead, after each check has reported once |

**Federated credential subject.** The README's setup command uses
`repo:open-regels/norm-editor:environment:<env>`. The token GitHub sent on 4
December had the subject
`repo:open-regels@329479288/norm-editor@1381027008:environment:acceptance`.
Azure compares the subject exactly, so the credential must use the second form.
It goes on the identities the workflows already use, `norm-editor-acc` and
`norm-editor-prod`, not on the `gh-norm-editor-<env>` identities the README would
create **(call)**. The README is corrected on both points. The roles the README lists
are checked on both identities at the same time.

Rulesets match the siblings: pull request required with no approvals, merge
commits only, no deletion, no force-push, no bypass actors.

## 10. Order of work

Each step is a pull request into `acc` unless noted.

1. Settings: create `acc`, default branch, tags, labels, alerts.
2. `ci.yml` and the production workflow; remove `deploy-acceptance.yml`; changelog
   change.
3. Pins and hashed requirements.
4. `zizmor.yml`, `semgrep.yml`, `renovate.json`, `SECURITY-PIPELINE.md`.
5. Gates with their scripts, tests and registers.
6. Advisory fixes.
7. Daily audit, quarterly review, SBOM.
8. Rulesets on; prove them with one pull request that must fail.
9. First promotion to `main`.

The Azure fix is needed before the `@triply/triplydb` update in step 6, which is
tested on acceptance, and before step 9; for the certificates, before 18 January.
The other steps can go ahead without it, but each merge to `acc` then shows a
failed deploy.

## 11. Left to the builder

Job layout inside `ci.yml`, caching, timeouts, the health probe per image, how
the scripts are parameterised for several directories, and exact versions of
actions and tools (start from the siblings' current pins).

## 12. Follow-up after this work

- **Triply token: rotation pending Peter's confirmation.** The token committed in
  `7d4602e` is in this public repository's history. Whether it has been rotated is
  unknown; Peter is not available, and the owner decided on 24 December 2026 to
  settle it after this work. Until then its `.gitleaksignore` entry stays, so the
  blocking gitleaks check passes, and `SECURITY-PIPELINE.md` lists the token as an
  open item.
