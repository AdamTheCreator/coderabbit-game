# The factory

Alert Five is built by a small software factory: coding agents write the changes, CodeRabbit checks
them, and a person decides what gets built and keeps the rules honest. This page describes how the
pieces fit. The step-by-step plan for switching them on is in [ROADMAP.md](ROADMAP.md).

## Who does what

| Role         | Who                                               | Job                                                                                   |
| ------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Maintainer   | You                                               | Decides what to build, owns the guardrails, approves anything that spends or merges   |
| Coding agent | Claude Code, later also CodeRabbit's Coding Agent | Turns an issue into a branch, code, tests and a pull request; answers review findings |
| Reviewer     | CodeRabbit                                        | Reviews every pull request, runs scanners, rates merge risk, labels, plans issues     |
| Gate         | GitHub Actions and rulesets                       | Runs the tests; refuses a merge when a required check fails                           |

## Three loops

```mermaid
flowchart LR
  subgraph T["Triage loop: what should be worked on next?"]
    direction TB
    T1["New issue"] --> T2["CodeRabbit enriches it:<br/>labels, duplicates, related PRs"]
    T2 --> T3["Label plan-me:<br/>CodeRabbit writes a plan"]
    T3 --> T4["Maintainer picks it"]
  end

  subgraph B["Build loop: turn one issue into a merged change"]
    direction TB
    B1["Agent: branch, code, tests"] --> B2["npm run check + e2e"]
    B2 --> B3["Pull request"]
    B3 --> B4["CI and CodeRabbit review"]
    B4 -->|findings| B5["Agent fixes or answers"]
    B5 --> B4
    B4 -->|clean| B6["Merge"]
  end

  subgraph M["Maintenance loop: keep it healthy"]
    direction TB
    M1["On a schedule"] --> M2["Security scan, dependency check,<br/>config and rule upkeep"]
    M2 --> M3["Findings become issues"]
  end

  T4 --> B1
  B6 --> M1
  M3 --> T1
```

**Build loop.** The inner loop, and the one that sets the pace. An agent takes one issue, makes a
branch, writes the code and its tests, and runs the local checks. It opens a pull request. CI runs
the tests; CodeRabbit reviews the diff and runs its scanners. The agent fixes each finding or
answers it, pushes, and the review runs again on the new commits. When both are clean, the change
merges.

**Triage loop.** Decides what enters the build loop and in what order. CodeRabbit enriches each new
issue (labels, likely duplicates, related pull requests) and, when asked with the `plan-me` label,
writes an implementation plan the agent can follow. On the pull request side, CodeRabbit's Triage
queue ranks open pull requests by how much human attention each needs.

**Maintenance loop.** Runs on a schedule rather than in response to a change. It looks for what
nobody is looking at: vulnerable dependencies, security findings across the whole codebase, stale
pull requests, rules that have drifted. What it finds becomes issues, which feed the triage loop.

## Guardrails

The factory only works if an agent cannot quietly lower the bar to get its own change through.
Each rule below is written down in the repository and enforced by a tool, not by good intentions.

| Rule                                             | Enforced by                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------- |
| The simulation is deterministic and DOM-free     | ESLint, `tsconfig.sim.json`, ast-grep rules in `rules/`, CodeRabbit           |
| Behaviour changes carry tests                    | CodeRabbit path instructions and a pre-merge check                            |
| `.coderabbit.yaml` is valid                      | `npm run validate:coderabbit` in CI                                           |
| Guardrail changes are explained                  | CodeRabbit path instructions and a pre-merge check; the pull request template |
| Authors cannot approve their own pull requests   | `reviews.auto_approvals.allow_author_approval: false`                         |
| New reviewer "learnings" wait for a human veto   | `knowledge_base.learnings.approval_delay`                                     |
| Workflows use least privilege and pinned actions | CodeRabbit (actionlint, zizmor) and path instructions                         |

Two gaps remain until [step 4](ROADMAP.md#step-4-gates-and-approvals):

1. **A pull request is reviewed with its own copy of `.coderabbit.yaml`.** So a pull request that
   loosens the config is reviewed by the loosened config. The fix is a setting in the CodeRabbit
   web app: read the configuration from the default branch, and do not let pull requests change
   it.
2. **Nothing blocks a merge yet.** The checks report; they do not refuse. Blocking needs a GitHub
   ruleset with required checks.

## What CodeRabbit's signals mean

These are easy to misread, so they are spelled out.

- **The `CodeRabbit` status check passing does not mean "no findings".** It means the review ran,
  or was skipped. Findings are in the comments. To block on findings, CodeRabbit has to request
  changes (automatic approvals, step 4) and GitHub has to require an approval.
- **A skipped review also passes.** Rate limits, paused reviews and drafts all skip.
- **Verify posts a report, not a check.** It cannot block a merge by itself.
- **Custom pre-merge checks read the diff. They cannot run code.** Tests belong in CI.
- **A broken `.coderabbit.yaml` does not fail the review.** CodeRabbit falls back to defaults.
  That is why CI validates the file.

## What is switched on

| Capability                                         | Now                                          | Switched on in |
| -------------------------------------------------- | -------------------------------------------- | -------------- |
| Pull request review, scanners                      | On                                           | Step 2         |
| Labels, merge risk, pre-merge checks (as warnings) | On                                           | Step 2         |
| Issue enrichment and planning                      | On                                           | Step 3         |
| Checks that block, automatic approval              | Off                                          | Step 4         |
| Configuration locked to `main`                     | Off (web app setting)                        | Step 4         |
| Verify (browser testing of pull requests)          | Off (scripts ready in `.coderabbit/verify/`) | Step 5         |
| Triage queue and pull request automations          | Off (web app)                                | Step 6         |
| Coding Agent, automations, finishing touches       | Offered, unused                              | Step 7         |
| Deep Scan, dependency upkeep, scheduled work       | Off                                          | Step 8         |

## Cost and limits

From CodeRabbit's documentation as read on 28 December 2026. Plans change; check the current
pricing page before relying on these numbers.

- A repository under a personal GitHub account is on the Individual Developer plan: a monthly
  allowance of credits shared by reviews, Verify, Deep Scan and the Coding Agent.
- **Private repository:** reviews spend credits. Verify can run automatically.
- **Public repository:** reviews are free under open-source limits, but only a few per hour, and
  Verify does not run automatically.
- Verify and Deep Scan cost noticeably more per run than a review. That is why both start off.

## Questions this project should answer

Things the documentation does not settle. Each is tested at the step shown.

| Question                                                                                       | Step |
| ---------------------------------------------------------------------------------------------- | ---- |
| Do commits authored by a coding agent count as a "second developer" on a private repo?         | 2    |
| Does CodeRabbit act on `@coderabbitai` commands posted by an agent's GitHub identity?          | 2    |
| Does the dependency scanner see `package-lock.json`, which is excluded from review by default? | 8    |
| Can Verify meaningfully test a canvas game through its HUD and debug hook?                     | 5    |
| How much of triage and automation works on a personal account rather than an organisation?     | 6    |
| How fast is the loop: issue to merged pull request, with and without a human in it?            | 9    |
