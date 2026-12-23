# GitHub Workflows Guide

This repository has four workflows. Releases are automatic: the version, the changelog and
the npm publish all come from the conventional commits on `main`.

## Workflow Overview

### 1. **🔄 Continuous Integration** (`ci.yml`)
- **Trigger**: Push to main, Pull requests, and a dispatch on the release PR branch by
  `release-and-publish.yml`
- **Purpose**: Automated testing and quality checks
- **Jobs**:
  - 🧪 **Quality Assurance & Testing**: format, lint, typecheck, tests with coverage, build, smoke,
    size, on Node 22, 24 and 26; the site build on Node 26
  - 📏 **Release PR byte counts against main**: on the release PR branch only. Compares its
    `docs/numbers.md` with main's and fails when a byte count grew by more than 2%, unless the
    release PR has the `size-increase-ok` label. Timings are printed, never compared
- **Features**:
  - Uploads the packed package (`npm pack`, so exactly the files `package.json` `files` publishes)
    for main branch commits
  - Ignores documentation-only pushes to main

### 2. **🚀 Release & Publish Package** (`release-and-publish.yml`)
- **Trigger**: Push to main. There is no manual dispatch
- **Purpose**: Keeps the release PR up to date, and tags, releases and publishes a merged one
- **Jobs**:
  - 🏷️ **Release PR and GitHub release**: runs release-please (the npm CLI, pinned to an exact
    version in `RELEASE_PLEASE`; it is the code `googleapis/release-please-action` runs). It tags
    `vX.Y.Z` and creates the GitHub release for a release PR just merged, then opens or updates the
    one release PR. Its config is `release-please-config.json` and `.release-please-manifest.json`
  - 📏 **Refresh docs/numbers.md on the release PR**: builds the release PR branch, runs
    `node scripts/measure.mjs`, commits `docs/numbers.md` to the branch when it changed, then
    dispatches `ci.yml` on the branch
  - 🔍 **Validate the tagged release**: checks out the tag, runs every check CI runs, uploads the
    packed package
  - 📦 **Publish Package to NPM**: checks out the tag, checks its version and runs
    `npm publish --access public --provenance` through the trusted publisher. A failed publish
    fails the job and the run
- **Nothing pushes to main**: release-please writes only the release PR branch, and creates the
  tag and the release through the API. The workflow runs only on pushes to main, never from a tag

### 3. **🔒 Dependency Security Audit** (`dependencies.yml`)
- **Trigger**: Weekly schedule (Mondays 9 AM UTC) + Manual
- **Purpose**: Security auditing of the installed dependencies
- **Jobs**:
  - 🔒 **Security Vulnerability Audit**: runs `npm audit --audit-level=high`
- **Features**:
  - Fails on any high or critical vulnerability, and when `npm audit` itself fails
  - Updates nothing and opens no PR: dependencies are raised by hand, one on purpose per PR

### 4. **🌐 Site** (`pages.yml`)
- **Trigger**: Push to main that touches the site, `src/`, the build or this workflow; Manual
- **Purpose**: Builds the library and the site (`scripts/build-site.mjs`) and deploys `_site/` to GitHub Pages
- **Jobs**:
  - 🔨 **Build the site**
  - 🚀 **Deploy to GitHub Pages**: runs in the `github-pages` environment

## Usage Instructions

### Release Process
1. Merge PRs with conventional commit titles. `feat` makes a minor release, `fix` and `perf` a
   patch, and a `!` or a `BREAKING CHANGE:` footer a major one. Other types (`docs`, `ci`,
   `chore`, `test`, ...) release nothing and stay out of the changelog.
2. After each push to main, the release PR (`chore: release X.Y.Z`, label `autorelease: pending`)
   holds the version bump in `package.json` and `package-lock.json` and the new `CHANGELOG.md`
   entry: `feat` under **Added**, `fix` under **Fixed**, `perf` under **Performance**, and breaking
   changes under release-please's own **⚠ BREAKING CHANGES** heading.
3. On the release PR, `docs/numbers.md` is measured again and committed, and CI runs. A byte count
   over 2% larger than main's fails **📏 Release PR byte counts against main**. If the growth is
   meant, add the `size-increase-ok` label and re-run that job. A size that moves a number the
   README quotes also fails `test/numbers.test.ts` until the README is updated.
4. The release PR is reviewed and merged like any other PR. The merge tags `vX.Y.Z`, creates the
   GitHub release with the CHANGELOG entry as its body, and publishes that tag to npm.

If a publish fails, the run fails. Re-run it (or push again to main): the publish job runs again
for as long as the version in `package.json` has a release and is not on npm.

### Testing Changes
1. **Create PR** against main branch
2. **🔄 CI workflow** runs automatically with 🧪 **Quality Assurance & Testing**
3. **Review test results** before merging
4. **Merge PR** when tests pass

### Dependency Audit
- **Automatic**: Runs every Monday with 🔒 **Security Vulnerability Audit**
- **Manual**: Go to Actions → 🔒 **Dependency Security Audit** → Run workflow
- **Updates**: there is no automated updater (Dependabot was removed in #205); raise a dependency by hand in its own PR

## Workflow Features

### Conflict Prevention
- **One release run at a time**: `release-and-publish.yml` runs in one concurrency group, in push order
- **No loop**: a push or PR made with `GITHUB_TOKEN` starts no workflow, so the release PR
  starts nothing by itself; the release workflow dispatches CI on it once, after the numbers commit
- **Path ignoring**: CI skips documentation-only pushes to main

### Error Handling
- **No hidden failures**: no step has `continue-on-error`; a failed publish fails the run
- **Published from the tag**: the publish job builds the tagged commit, never `main` at publish time
- **Logging**: each publish writes its result to the GitHub Step Summary

### Security
- **No stored npm token**: npm publishing uses trusted publishing (OIDC)
- **No install scripts beside the OIDC token**: the publish job installs with `npm ci --ignore-scripts`
- **Audit integration**: Automatic security vulnerability detection
- **Least permissions**: each job asks only for what it writes

## Required Secrets

- **`GITHUB_TOKEN`**: Automatically provided by GitHub

No npm token is needed. See [npm Trusted Publishing](#npm-trusted-publishing).

## Repository settings the release flow needs (owner, once)
- **Settings → Actions → General → Workflow permissions**: "Allow GitHub Actions to create and
  approve pull requests", so release-please can open the release PR with `GITHUB_TOKEN`.
- **Settings → Environments → `npm`**: no required reviewers, so a merged release PR publishes
  without a click. The environment stays: npm's trusted publisher is bound to it.
- A `size-increase-ok` label.

## npm Trusted Publishing

The release workflow publishes to npm with
[trusted publishing](https://docs.npmjs.com/trusted-publishers): the job requests a GitHub
OIDC token (`id-token: write`) and npm exchanges it for a short-lived publish token. npm also
attaches a provenance attestation (`--provenance`) linking each version to the workflow run that built it.

### Workflow requirements
- `permissions: id-token: write` on the publishing job
- Node 22.14+ and npm 11.5.1+ (publishing jobs use Node 24; a step upgrades npm if needed)
- `repository.url` in `package.json` must match `https://github.com/setkernel/dotted-world-map`

### npm-side setting (package owner, once)
On npmjs.com, open **dotted-world-map → Settings → Trusted Publisher**, choose
**GitHub Actions**, and add this entry:

| Field | Value |
| --- | --- |
| Organization or user | `setkernel` |
| Repository | `dotted-world-map` |
| Workflow filename | `release-and-publish.yml` |
| Environment | `npm` |

The workflow filename is only the file name, not the path. Renaming the workflow file or the
environment breaks publishing until the entry on npmjs.com is updated to match.

After one release publishes successfully through the trusted publisher, revoke the old npm token
on npmjs.com and delete the `NPM_TOKEN` repository secret. Optionally, under **Publishing access**,
require 2FA and disallow tokens so only the trusted publisher can publish.

## Troubleshooting

### No Release PR
1. Check that commits since the last release include a `feat`, `fix` or `perf`
2. Check the "Allow GitHub Actions to create and approve pull requests" setting
3. Read the 🏷️ **Release PR and GitHub release** job's log

### Release Not Publishing
1. Check the trusted publisher entry on npmjs.com matches the workflow filename (see [npm Trusted Publishing](#npm-trusted-publishing))
2. Verify you are an owner of the `dotted-world-map` package on npm
3. Check whether the run waits for approval in the `npm` environment (it should not)
4. Read the 📦 **Publish Package to NPM** job's log and summary, then re-run the workflow

### CI Failures
1. Review test output in workflow logs
2. Fix issues in new PR

### Dependency Issues
1. Check the weekly 🔒 **Dependency Security Audit** run and its step summary
2. Fix a high or critical vulnerability in its own PR

## Best Practices

1. **Write conventional commit titles**: they choose the version and write the changelog
2. **Never bump the version by hand**: the release PR does it and writes the `CHANGELOG.md` entry
3. **Never `npm publish` by hand**: only the release workflow publishes

## Migration from Old Workflows

The current system replaces:
- ❌ `publish.yml` (had circular trigger issues)
- ❌ `release.yml` (caused version conflicts)
- ❌ the manual `workflow_dispatch` of `release-and-publish.yml`, which bumped the version, pushed
  the bump to main and listed commit titles as the release notes (replaced by release-please, #172)
- ✅ `ci.yml` → **🔄 Continuous Integration** (clean CI/CD)
- ✅ `release-and-publish.yml` → **🚀 Release & Publish Package** (release PR, tag, release, publish)
- ✅ `dependencies.yml` → **🔒 Dependency Security Audit** (weekly audit)
- ✅ `pages.yml` → **🌐 Site** (builds and deploys dotted-world-map.com)
- ❌ `emergency-publish.yml` (removed: every publish goes through the reviewed release workflow)

## Workflow Architecture

For a complete visual representation of workflow dependencies and job flows, see:
- 📊 **[Workflow Architecture Diagram](.github/WORKFLOW_DIAGRAM.md)**

### Key Architecture Benefits:
- ✅ **No Circular Dependencies**: the release workflow dispatches CI once per release PR update, and CI starts nothing
- ✅ **Clear Job Dependencies**: Sequential execution with proper `needs:` chains
- ✅ **Single Publish Path**: Only the release workflow publishes, from the release tag
- ✅ **Reviewed Releases**: a release happens only when a reviewed release PR merges
