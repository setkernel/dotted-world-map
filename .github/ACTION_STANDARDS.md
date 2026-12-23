# GitHub Actions Standards

How the four workflows in `.github/workflows/` use actions. The workflow files are the source of
truth: when this page and a workflow disagree, the workflow is right and this page is stale.

## Rules

- Pin every action to a full commit SHA, with its version in a comment:
  `uses: actions/checkout@<sha> # v7.0.1`. Never a tag or a branch.
- Workflows run on GitHub-hosted runners (`ubuntu-latest`); this repository is public, so never a
  self-hosted runner.
- Each workflow sets `permissions:` to the least it needs (`contents: read` unless it writes).
- No stored publish token: npm publishing uses trusted publishing (OIDC). See `WORKFLOWS.md`.

## Actions in use

| Action | Used in |
| --- | --- |
| `actions/checkout` | all four workflows |
| `actions/setup-node` | all four workflows |
| `actions/upload-artifact` | `ci.yml` (build output of pushes to main) |
| `actions/configure-pages`, `actions/upload-pages-artifact`, `actions/deploy-pages` | `pages.yml` |
| `ncipollo/release-action` | `release-and-publish.yml` (creates the GitHub release) |

The pinned SHA and version of each are in the workflow files; list them with
`grep -n 'uses:' .github/workflows/*.yml`.

## Node versions

- `ci.yml` tests on a matrix of Node `22.x`, `24.x` and `26.x`.
- `pages.yml`, `dependencies.yml` and the build jobs of `release-and-publish.yml` use Node `26.x`.
- The npm publish job of `release-and-publish.yml` uses Node `24.x` (`PUBLISH_NODE_VERSION`) with
  `registry-url: https://registry.npmjs.org`.

## Updating an action

1. Find the release you want and its commit SHA.
2. Change the SHA and the version comment in every workflow that uses the action.
3. Open a PR; CI runs on it. A PR that touches `.github/` is held for the owner's review.
