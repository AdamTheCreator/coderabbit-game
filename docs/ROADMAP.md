# Roadmap

The plan for building the factory one step at a time. Each step switches on one part of
CodeRabbit, uses it on real work, and writes down what was learned. The game grows as a side effect.

How the parts fit together is in [FACTORY.md](FACTORY.md).

**Legend:** _You_ means the maintainer, usually because it needs a web app, a decision or a
payment. _Agent_ means a coding agent such as Claude Code.

| Step | Topic                       | CodeRabbit features                                              | Status |
| ---- | --------------------------- | ---------------------------------------------------------------- | ------ |
| 0    | Foundations                 | Configuration as code, code guidelines, ast-grep rules           | Done   |
| 1    | Connect the repository      | GitHub App, connector                                            | Next   |
| 2    | First reviewed pull request | Review, walkthrough, scanners, merge risk, chat commands         |        |
| 3    | Issue triage loop           | Issue enrichment, labels, planning                               |        |
| 4    | Gates and approvals         | Pre-merge checks, automatic approvals, configuration source      |        |
| 5    | Verify                      | Browser testing of pull requests                                 |        |
| 6    | Pull request triage         | Triage queue, pull request automations                           |        |
| 7    | Hands-off lane              | Coding Agent, automations, finishing touches, post-merge actions |        |
| 8    | Maintenance loop            | Deep Scan, dependency checks, scheduled work, learnings, reports |        |
| 9    | Measure                     | Dashboard, reports                                               |        |

## Step 0: Foundations

**Goal:** a repository an agent can work in safely before any reviewer is attached.

- [x] A playable skeleton: a jet that flies, a HUD, a title and pause screen.
- [x] A deterministic simulation with tests, and the lint and type rules that keep it that way.
- [x] Browser tests that read the game through a debug hook instead of pixels.
- [x] `.coderabbit.yaml`, with a validator in CI.
- [x] `AGENTS.md`: one set of rules for coding agents and for the reviewer.
- [x] ast-grep rules, Verify scripts, issue and pull request templates, CI workflow.

**Learned:** design for testability first. Everything later (review, Verify, automation) depends on
a machine being able to tell whether the game works.

## Step 1: Connect the repository

**Goal:** CodeRabbit can see the repository and agents can push to it.

- [ ] _You:_ create the empty GitHub repository.
- [ ] _You:_ install the CodeRabbit GitHub App on it.
- [ ] _You:_ give the coding agent's GitHub App access to it.
- [ ] _You:_ sign in to the CodeRabbit connector, so the agent can read reviews and triage data.
- [ ] _Agent:_ push `main`.

**Decide:** private or public. See "Cost and limits" in [FACTORY.md](FACTORY.md).

## Step 2: First reviewed pull request

**Goal:** see a full review, and run the fix loop once by hand.

The pull request is the combat core: bandits, a cannon, waves, score.

- [x] _Agent:_ build it on the branch `feat/bandits-and-cannon`.
- [ ] _Agent:_ open the pull request from that branch.
- [ ] Read the walkthrough together: summary, changed files, sequence diagram, review effort,
      merge risk, review details (which guidelines and tools ran).
- [ ] _Agent:_ fix or answer each finding; push; watch the incremental review.
- [ ] Try the commands: `@coderabbitai configuration`, `@coderabbitai help`, a question about the
      code, `@coderabbitai review --with-config` to compare the `assertive` profile.
- [ ] _You:_ merge.

**Answers to find:** does a commit authored by an agent stop reviews on a private repository? Does
CodeRabbit act on commands the agent posts? Which scanners actually ran?

## Step 3: Issue triage loop

**Goal:** an issue goes in, a plan comes out, an agent builds it.

- [ ] _Agent:_ file the first issues from [BACKLOG.md](BACKLOG.md).
- [ ] Watch enrichment: labels applied, duplicates and related pull requests found.
- [ ] _You:_ add `plan-me` to one issue; read the plan CodeRabbit writes.
- [ ] _Agent:_ build it from the plan; the pull request says `Closes #<number>`.
- [ ] Check the linked-issue assessment in the review: does the change meet the issue?

**Answers to find:** how good is the plan compared with one the agent writes itself? What does
enrichment cost?

## Step 4: Gates and approvals

**Goal:** the checks stop being advice and start blocking.

- [ ] _You:_ add a GitHub ruleset on `main`: require a pull request, require the CI checks.
- [ ] _You:_ in the CodeRabbit web app, read the configuration from the default branch and do not
      allow pull requests to change it.
- [ ] _Agent:_ in a pull request, turn on `reviews.auto_approvals` with a `max_merge_risk`, and
      raise the pre-merge checks from `warning` to `error`. Test it first on a draft pull request
      with `@coderabbitai review --preview-config`.
- [ ] Try to break it: open a pull request that weakens a rule and see what stops it.

**Answers to find:** who can approve what on a one-person repository? What exactly blocks a merge?

## Step 5: Verify

**Goal:** CodeRabbit plays the game in a browser to check a pull request.

- [ ] _You:_ create the Verify environment in the web app. Setup script
      `bash -e .coderabbit/verify/setup.sh`, startup script `bash -e .coderabbit/verify/startup.sh`,
      start URL `http://localhost:4173`.
- [ ] Run it on one pull request with `@coderabbitai verify`; read the report and its evidence.
- [ ] Decide whether `verify.auto_verify` is worth its cost, and for which labels.

**Answers to find:** can it test a canvas game through the HUD, `?seed=`, `?autopilot=1` and
`window.__ALERT_FIVE__`? What does a run cost?

## Step 6: Pull request triage

**Goal:** with several pull requests open, know which need a human.

- [ ] Open several pull requests of different risk at once.
- [ ] Read the Triage queue: how much review each needs, and why.
- [ ] _You:_ add a "merge low-risk changes" automation in shadow mode, so it labels what it would
      merge without merging.
- [ ] Compare its choices with yours; only then let it merge.
- [ ] Add automations to fix failing pull requests and to close stale ones.

## Step 7: Hands-off lane

**Goal:** an issue is fixed without a person starting the work.

- [ ] Finishing touches on a pull request: generate unit tests, simplify, fix comments.
- [ ] A custom recipe, for example "add a changelog entry".
- [ ] _You:_ an automation that turns an issue labelled `ready-for-agent` into a pull request.
- [ ] A post-merge action, for example "open issues for findings that were not addressed".
- [ ] Set a spending cap before leaving anything running.

**Answers to find:** how does CodeRabbit's Coding Agent compare with Claude Code on the same issue?

## Step 8: Maintenance loop

**Goal:** the repository stays healthy without anyone remembering to look.

- [ ] A whole-repository security scan (Deep Scan); findings become issues.
- [ ] Dependency updates as pull requests; check whether the dependency scanner reports on them.
- [ ] A scheduled job that refreshes the vendored CodeRabbit schema and revalidates the config.
- [ ] Review what CodeRabbit has learned from review replies; prune what is wrong.
- [ ] `@coderabbitai emit path instructions`: let the reviewer propose its own rules.
- [ ] A weekly report.

## Step 9: Measure

**Goal:** numbers for "how fast can we develop?".

- [ ] Time from issue opened to pull request merged, per lane (agent with a person, hands-off).
- [ ] Review rounds per pull request; findings per pull request; findings that were wrong.
- [ ] Cost per merged pull request.
- [ ] What slowed things down most, and whether a rule or a tool would remove it.
