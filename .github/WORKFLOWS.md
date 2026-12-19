# GitHub Workflows Guide

This repository uses a streamlined workflow system designed to prevent conflicts and ensure reliable releases.

## Workflow Overview

### 1. **🔄 Continuous Integration** (`ci.yml`)
- **Trigger**: Push to main, Pull requests
- **Purpose**: Automated testing and quality checks
- **Jobs**:
  - 🧪 **Quality Assurance & Testing**: Comprehensive testing, building, and validation
- **Features**:
  - Runs tests and builds on every push/PR
  - Uploads build artifacts for main branch commits
  - Ignores documentation-only changes

### 2. **🚀 Release & Publish Package** (`release-and-publish.yml`)
- **Trigger**: Manual workflow dispatch only
- **Purpose**: Unified release creation and package publishing
- **Jobs**:
  - 🔍 **Pre-Release Validation & Testing**: Comprehensive validation before release
  - 🏷️ **Create GitHub Release**: Version bumping and GitHub release creation
  - 📦 **Publish Package to NPM**: Trusted publishing with provenance
  - 📣 **Send Release Completion Notifications**: Final status reporting
- **Features**:
  - Version bumping (patch/minor/major)
  - Automatic changelog generation
  - Publishes to npm as `dotted-world-map`
  - Dry run mode for testing
  - Emergency skip tests option
  - Comprehensive status reporting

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

### Normal Release Process
1. **Go to Actions** → **🚀 Release & Publish Package**
2. **Click "Run workflow"**
3. **Select version type**: patch/minor/major
4. **Optional**: Enable dry run to preview
5. **Click "Run workflow"**

The workflow will:
- 🔍 **Pre-Release Validation**: Run comprehensive tests and validation
- 🏷️ **Create GitHub Release**: Bump version and create release with changelog
- 📦 **Publish to NPM**: Deploy to the npm registry
- 📣 **Send Notifications**: Provide comprehensive status reports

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
- **No circular triggers**: Release workflow only runs manually
- **Path ignoring**: CI skips documentation-only changes
- **Conditional execution**: Jobs run only when needed
- **Proper dependencies**: Jobs wait for prerequisites

### Error Handling
- **Graceful failures**: Jobs continue even if some steps fail
- **Comprehensive logging**: Detailed status in GitHub Step Summary
- **Emergency options**: Skip tests for critical fixes
- **Dry run mode**: Test releases without creating them

### Security
- **No stored npm token**: npm publishing uses trusted publishing (OIDC)
- **Access control**: Manual triggers only for releases
- **Audit integration**: Automatic security vulnerability detection
- **Approval required**: the npm publish job runs in the `npm` environment, which needs the owner's approval, and only from the default branch or a release tag

## Required Secrets

- **`GITHUB_TOKEN`**: Automatically provided by GitHub

No npm token is needed. See [npm Trusted Publishing](#npm-trusted-publishing).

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

After one dispatched release publishes successfully, revoke the old npm token on npmjs.com and
delete the `NPM_TOKEN` repository secret. Optionally, under **Publishing access**, require
2FA and disallow tokens so only the trusted publisher can publish.

## Troubleshooting

### Release Not Publishing
1. Check the trusted publisher entry on npmjs.com matches the workflow filename (see [npm Trusted Publishing](#npm-trusted-publishing))
2. Verify you are an owner of the `dotted-world-map` package on npm
3. Check the run is waiting for approval in the `npm` environment
4. Check workflow logs for detailed error messages

### CI Failures
1. Review test output in workflow logs
2. Fix issues in new PR

### Dependency Issues
1. Check the weekly 🔒 **Dependency Security Audit** run and its step summary
2. Fix a high or critical vulnerability in its own PR

## Best Practices

1. **Use Release & Publish** for all normal releases
2. **Enable dry run** when testing release process
3. **Follow semantic versioning** (patch/minor/major)
4. **Write clear commit messages** (used in changelog)

## Migration from Old Workflows

The new streamlined system replaces:
- ❌ `publish.yml` (had circular trigger issues)
- ❌ `release.yml` (caused version conflicts)
- ✅ `ci.yml` → **🔄 Continuous Integration** (clean CI/CD)
- ✅ `release-and-publish.yml` → **🚀 Release & Publish Package** (unified process)
- ✅ `dependencies.yml` → **🔒 Dependency Security Audit** (weekly audit)
- ✅ `pages.yml` → **🌐 Site** (builds and deploys dotted-world-map.com)
- ❌ `emergency-publish.yml` (removed: every publish goes through the reviewed release workflow)

## Workflow Architecture

For a complete visual representation of workflow dependencies and job flows, see:
- 📊 **[Workflow Architecture Diagram](.github/WORKFLOW_DIAGRAM.md)**

### Key Architecture Benefits:
- ✅ **No Circular Dependencies**: Each workflow is properly isolated
- ✅ **Clear Job Dependencies**: Sequential execution with proper `needs:` chains
- ✅ **Single Publish Path**: Only the release workflow publishes, behind the `npm` environment
- ✅ **Manual Release Control**: Prevents accidental version bumps