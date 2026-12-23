# GitHub Workflows Architecture Diagram

## Complete Workflow Dependency Flow

```mermaid
graph TD
    %% Triggers
    PUSH[Push to main] --> CI
    PUSH --> RELEASE
    PR[Pull Request] --> CI
    SCHEDULE[Monday 9 AM UTC] --> DEPS
    MANUAL_DEPS[Manual: Dependencies] --> DEPS
    PUSH_SITE[Push to main touching the site or src] --> SITE
    MANUAL_SITE[Manual: Site] --> SITE
    
    %% CI Workflow
    subgraph CI ["🔄 Continuous Integration"]
        CI_QA[🧪 Quality Assurance & Testing]
        CI_NUMBERS[📏 Release PR byte counts against main]
    end
    
    %% Release & Publish Workflow
    subgraph RELEASE ["🚀 Release & Publish Package"]
        REL_PLEASE[🏷️ Release PR and GitHub release]
        REL_NUMBERS[📏 Refresh docs/numbers.md on the release PR]
        REL_VALIDATION[🔍 Validate the tagged release]
        REL_PUBLISH[📦 Publish Package to NPM]
        
        REL_PLEASE -->|release PR open| REL_NUMBERS
        REL_PLEASE -->|tag not on npm| REL_VALIDATION
        REL_VALIDATION --> REL_PUBLISH
    end
    
    %% Dependencies Workflow
    subgraph DEPS ["🔒 Dependency Security Audit"]
        DEPS_AUDIT[🔒 Security Vulnerability Audit]
    end
    
    %% Site Workflow
    subgraph SITE ["🌐 Site"]
        SITE_BUILD[🔨 Build the site]
        SITE_DEPLOY[🚀 Deploy to GitHub Pages]
        
        SITE_BUILD --> SITE_DEPLOY
    end
    
    %% External Dependencies
    NPM_REGISTRY[(NPM Registry)]
    GITHUB_RELEASES[(GitHub Releases and tags)]
    RELEASE_PR[(Release PR branch)]
    GITHUB_PAGES[(GitHub Pages)]
    
    %% Workflow Dependencies
    REL_PLEASE --> GITHUB_RELEASES
    REL_PLEASE --> RELEASE_PR
    REL_NUMBERS -->|commits docs/numbers.md| RELEASE_PR
    REL_NUMBERS -->|dispatches ci.yml on the branch| CI
    REL_PUBLISH --> NPM_REGISTRY
    SITE_DEPLOY --> GITHUB_PAGES
    
    %% Styling
    classDef workflow fill:#e1f5fe,stroke:#0288d1,stroke-width:2px
    classDef job fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
    classDef external fill:#e8f5e8,stroke:#2e7d32,stroke-width:2px
    classDef trigger fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    
    class CI,RELEASE,DEPS,SITE workflow
    class CI_QA,CI_NUMBERS,REL_PLEASE,REL_NUMBERS,REL_VALIDATION,REL_PUBLISH,DEPS_AUDIT,SITE_BUILD,SITE_DEPLOY job
    class NPM_REGISTRY,GITHUB_RELEASES,RELEASE_PR,GITHUB_PAGES external
    class PUSH,PR,SCHEDULE,MANUAL_DEPS,PUSH_SITE,MANUAL_SITE trigger
```

## Workflow Trigger Analysis

### No Circular Dependencies ✅

```mermaid
graph LR
    PUSH[Push to main] --> CI_RUN[CI runs]
    PUSH --> REL_RUN[Release runs]
    PR[Pull Request] --> CI_RUN
    
    REL_RUN --> REL_BRANCH[Writes the release PR branch with GITHUB_TOKEN]
    REL_BRANCH -.->|starts no workflow| CI_RUN
    REL_RUN --> DISPATCH[Dispatches ci.yml on the release PR branch, once]
    DISPATCH --> CI_RUN
    
    MERGE[Release PR merged] --> PUSH
    
    %% This is NOT circular because:
    %% 1. Pushes and PRs made with GITHUB_TOKEN start no workflow
    %% 2. CI starts nothing
    %% 3. The release workflow never pushes to main
    
    CI_RUN -.->|Does NOT trigger| REL_RUN
    
    classDef safe fill:#e8f5e8,stroke:#2e7d32,stroke-width:2px
    classDef trigger fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    
    class CI_RUN,REL_BRANCH,DISPATCH safe
    class PUSH,PR,MERGE,REL_RUN trigger
```

## Job Dependencies Within Workflows

### 🚀 Release & Publish Package Flow

```mermaid
graph TD
    START[Push to main] --> REL_PLEASE[🏷️ release-please: github-release, then release-pr]
    
    REL_PLEASE --> OPEN{Release PR open?}
    OPEN -->|Yes| REL_NUMBERS[📏 Build the branch, measure, commit docs/numbers.md]
    REL_NUMBERS --> CI_DISPATCH[🔄 Dispatch ci.yml on the branch]
    
    REL_PLEASE --> TAGGED{Release vX.Y.Z exists and npm lacks X.Y.Z?}
    TAGGED -->|Yes| REL_VALIDATION[🔍 Check out the tag, run every check]
    REL_VALIDATION --> REL_PUBLISH[📦 npm publish --provenance from the tag]
    TAGGED -->|No| DONE[Nothing to publish]
    
    classDef job fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
    classDef decision fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    
    class REL_PLEASE,REL_NUMBERS,CI_DISPATCH,REL_VALIDATION,REL_PUBLISH job
    class OPEN,TAGGED decision
```

## Workflow Isolation Analysis

### ✅ Isolation Achieved

```mermaid
graph TD
    subgraph ISOLATED ["Workflow Isolation"]
        CI_ISOLATED[🔄 CI: push, PR, dispatch on the release PR branch]
        REL_ISOLATED[🚀 Release: push to main only]
        DEPS_ISOLATED[🔒 Dependencies: Schedule/Manual only]
        SITE_ISOLATED[🌐 Site: Push to main/Manual only]
    end
    
    REL_ISOLATED -->|Dispatches on the release PR branch| CI_ISOLATED
    CI_ISOLATED -.->|No dependencies| REL_ISOLATED
    REL_ISOLATED -.->|No dependencies| DEPS_ISOLATED
    
    REL_ISOLATED -->|Creates release with GITHUB_TOKEN| GITHUB_RELEASES[(GitHub Releases)]
    GITHUB_RELEASES -.->|Starts no workflow| REL_ISOLATED
    
    classDef isolated fill:#e8f5e8,stroke:#2e7d32,stroke-width:2px
    classDef external fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
    
    class CI_ISOLATED,REL_ISOLATED,DEPS_ISOLATED,SITE_ISOLATED isolated
    class GITHUB_RELEASES external
```

## Validation Results

### ✅ No Circular Dependencies Found

1. **CI Workflow**: triggered by push, PR or the release workflow's dispatch; never triggers other workflows
2. **Release Workflow**: push to main only; it never pushes to main, and what it writes with `GITHUB_TOKEN` starts no workflow
3. **Dependencies Workflow**: Schedule/Manual only, audits and changes nothing
4. **Site Workflow**: Push to main or Manual, deploys to GitHub Pages and triggers nothing

### ✅ GitHub Actions Compliance

1. **Release PR, tag and release**: the release-please CLI, pinned to an exact npm version, with `contents`, `issues` and `pull-requests: write`
2. **Permissions**: each job asks only for what it writes; the publish job only `contents: read` and `id-token: write`
3. **Token Management**: Uses `GITHUB_TOKEN` for authentication; npm uses OIDC
4. **Output Handling**: the tag, version and release PR branch pass between jobs as job outputs

### ✅ Proper Job Dependencies

1. **Sequential jobs**: Each job waits for prerequisites using `needs:`
2. **Conditional execution**: Jobs run only when conditions are met
3. **Single publish path**: npm publishing builds and publishes the release tag, after every check passes on it

### ✅ Clean Trigger Design

1. **Reviewed releases**: a release happens only when the reviewed release PR merges
2. **Isolated CI**: Runs tests without side effects
3. **Scheduled dependencies**: Automated security without conflicts
4. **Default branch only**: the release workflow runs only on pushes to main

## Summary

The workflow architecture is **conflict-free** and **dependency-safe**:

- 🔄 **CI**: Isolated testing and quality checks, and the release PR's byte counts
- 🚀 **Release**: release PR from conventional commits; merging it tags, releases and publishes
- 🔒 **Dependencies**: Weekly security audit
- 🌐 **Site**: Builds and deploys dotted-world-map.com

All workflows operate with clear boundaries and no circular dependencies.
