# Oracle-Verified Performance Wave

> An automated "linter" for Drips contributor rewards — points are adjusted in real time based on verifiable code-quality signals from external oracles.

---

## Table of Contents

- [Overview](#overview)
- [Why This Exists](#why-this-exists)
- [Scoring Formula](#scoring-formula)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Oracle Integrations](#oracle-integrations)
  - [CodeCov](#codecov)
  - [SonarQube](#sonarqube)
- [Core Logic](#core-logic)
- [Setup](#setup)
- [Environment Variables](#environment-variables)
- [Running the Project](#running-the-project)
- [Extending the System](#extending-the-system)

---

## Overview

The Oracle-Verified Performance Wave is a TypeScript service that sits between a maintainer's point assignment and the final reward recorded in the DripsWave registry. Before any points are committed, the service queries two external code-quality oracles — **CodeCov** (test coverage) and **SonarQube** (static analysis) — and uses their responses to compute a `healthFactor` between `0.0` and `1.0`. The contributor's final reward is:

```
finalPoints = basePoints × healthFactor
```

This makes reward manipulation significantly harder: a contributor cannot game points by submitting low-quality code or deleting tests, because the oracles will automatically reduce the multiplier.

---

## Why This Exists

Traditional bounty and reward systems rely entirely on human review. This creates two problems:

1. **Subjectivity** — maintainers may reward effort over outcome.
2. **Gaming** — contributors can delete tests, skip coverage, or ignore linting warnings to ship faster and still collect full rewards.

By anchoring rewards to objective, machine-readable signals (coverage ratios and quality gate statuses), the system enforces a baseline standard automatically. Maintainers still set the base points; the oracles decide the final multiplier.

---

## Scoring Formula

```
finalPoints   = basePoints × healthFactor
healthFactor  = (coverageFactor + qualityFactor) / 2
```

| Signal | Oracle | How It's Computed |
|---|---|---|
| `coverageFactor` | CodeCov PR diff API | `coverageAfter / coverageBefore`, capped at `1.0` |
| `qualityFactor` | SonarQube quality gate API | `OK → 1.0`, `WARN → 0.75`, `ERROR → 0.5`, unknown → `0.0` |

### Example Scenarios

| Situation | coverageFactor | qualityFactor | healthFactor | 100 pts → |
|---|---|---|---|---|
| Coverage up, gate OK | 1.0 | 1.0 | **1.00** | 100 pts |
| Coverage down 10%, gate OK | 0.90 | 1.0 | **0.95** | 95 pts |
| Tests deleted, gate WARN | 0.70 | 0.75 | **0.725** | 72.5 pts |
| No tests, gate ERROR | 0.50 | 0.50 | **0.50** | 50 pts |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Maintainer                           │
│              assigns basePoints for a PR                    │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                   finalizePoints()                          │
│                                                             │
│   ┌─────────────────────┐   ┌─────────────────────────┐    │
│   │   CodeCov Oracle    │   │   SonarQube Oracle      │    │
│   │                     │   │                         │    │
│   │  GET /pulls/:prId   │   │  GET /qualitygates/     │    │
│   │  → coverageFactor   │   │    project_status       │    │
│   │    (0.0 – 1.0)      │   │  → qualityFactor        │    │
│   │                     │   │    (0.5 / 0.75 / 1.0)   │    │
│   └──────────┬──────────┘   └────────────┬────────────┘    │
│              │                           │                  │
│              └─────────┬─────────────────┘                  │
│                        │                                    │
│              healthFactor = avg(both)                       │
│              finalPoints  = base × healthFactor             │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                  DripsWave Registry                         │
│           updateRegistry(userId, finalPoints)               │
└─────────────────────────────────────────────────────────────┘
```

Both oracle calls are made **in parallel** (`Promise.all`) to keep latency low. The registry write only happens after both oracles respond successfully.

---

## Project Structure

```
.
├── package.json
├── tsconfig.json
├── README.md
└── src/
    ├── codecov.ts        — CodeCov API client (coverage impact)
    ├── sonarqube.ts      — SonarQube API client (quality gate)
    ├── dripswave.ts      — DripsWave registry stub
    ├── finalizePoints.ts — Core orchestration and scoring logic
    └── index.ts          — Entry point / usage example
```

---

## Oracle Integrations

### CodeCov

Queries the [CodeCov v2 REST API](https://docs.codecov.com/reference) for a specific pull request and computes the ratio of coverage after the PR versus before.

```typescript
// src/codecov.ts
import axios from "axios";

export async function getCoverageImpact(
  service: string, // "github" | "gitlab" | "bitbucket"
  owner: string,
  repo: string,
  prId: number,
  token: string
): Promise<number> {
  const { data } = await axios.get(
    `https://codecov.io/api/v2/${service}/${owner}/${repo}/pulls/${prId}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  const before: number = data.base_totals?.coverage ?? 100;
  const after:  number = data.head_totals?.coverage ?? 100;

  // A drop in coverage returns a value < 1.0; an increase is capped at 1.0
  return Math.min(after / before, 1.0);
}
```

**Key behaviour:**
- If coverage goes from `80%` → `76%`, the factor is `0.95`.
- If a contributor deletes test files, coverage can drop sharply, e.g. `80%` → `40%` → factor `0.50`.
- Coverage improvements beyond the baseline are capped at `1.0` (no bonus multiplier).

---

### SonarQube

Queries the SonarQube (or SonarCloud) quality gate status for the project and maps the textual status to a numeric factor.

```typescript
// src/sonarqube.ts
import axios from "axios";

export async function getQualityGateFactor(
  host: string,       // e.g. "https://sonarcloud.io"
  projectKey: string,
  token: string
): Promise<number> {
  const { data } = await axios.get(
    `${host}/api/qualitygates/project_status`,
    {
      params: { projectKey },
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  const status: string = data.projectStatus?.status ?? "UNKNOWN";
  const map: Record<string, number> = { OK: 1.0, WARN: 0.75, ERROR: 0.5 };
  return map[status] ?? 0.0;
}
```

**Status mapping:**

| SonarQube Status | Meaning | Factor |
|---|---|---|
| `OK` | All quality conditions pass | `1.0` |
| `WARN` | Some conditions are borderline | `0.75` |
| `ERROR` | One or more conditions failed | `0.5` |
| Unknown / unreachable | Cannot verify | `0.0` |

---

## Core Logic

`finalizePoints` is the single entry point that orchestrates both oracles and writes the result to the registry.

```typescript
// src/finalizePoints.ts
import { getCoverageImpact }   from "./codecov";
import { getQualityGateFactor } from "./sonarqube";
import { DripsWave }            from "./dripswave";

export interface OracleConfig {
  codecov: { service: string; owner: string; repo: string; token: string };
  sonar:   { host: string; projectKey: string; token: string };
}

export async function finalizePoints(
  userId: string,
  basePoints: number,
  prId: number,
  config: OracleConfig
): Promise<number> {
  // Query both oracles concurrently
  const [coverageFactor, qualityFactor] = await Promise.all([
    getCoverageImpact(
      config.codecov.service, config.codecov.owner,
      config.codecov.repo, prId, config.codecov.token
    ),
    getQualityGateFactor(
      config.sonar.host, config.sonar.projectKey, config.sonar.token
    ),
  ]);

  const healthFactor = (coverageFactor + qualityFactor) / 2;
  const finalPoints  = basePoints * healthFactor;

  await DripsWave.updateRegistry(userId, finalPoints);
  return finalPoints;
}
```

---

## Setup

**Prerequisites:** Node.js ≥ 18, npm ≥ 9.

```bash
# Clone / navigate to the project
cd "The Oracle-Verified Performance Wave"

# Install dependencies
npm install
```

---

## Environment Variables

Create a `.env` file or export these in your shell before running:

```env
# CodeCov
CODECOV_TOKEN=your_codecov_token
CODECOV_SERVICE=github          # github | gitlab | bitbucket
CODECOV_OWNER=my-org
CODECOV_REPO=my-repo

# SonarQube / SonarCloud
SONAR_TOKEN=your_sonar_token
SONAR_HOST=https://sonarcloud.io
SONAR_PROJECT_KEY=my-org_my-repo
```

---

## Running the Project

```bash
# Development (ts-node, no compile step)
npm run dev

# Production
npm run build
npm start
```

**Example output:**

```
[finalizePoints] PR #42 | coverage=0.95 quality=1.00 → health=0.975 | 100 → 97.50 pts
[DripsWave] alice: 0 → 97.5 pts
Final awarded points: 97.50
```

---

## Extending the System

| What to change | Where |
|---|---|
| Add a third oracle (e.g. Snyk for security) | Create `src/snyk.ts`, add its factor to the average in `finalizePoints.ts` |
| Replace the in-memory registry with on-chain calls | Swap the body of `DripsWave.updateRegistry` in `src/dripswave.ts` |
| Adjust quality gate weights | Change the averaging formula in `finalizePoints.ts` |
| Add a penalty floor (never below X pts) | Clamp `finalPoints` after the multiplication |
| Trigger on CI events | Call `finalizePoints` from a GitHub Actions step or webhook handler |
