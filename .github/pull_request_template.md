## What changed

<!-- One or two sentences. What does the game or the factory do now that it did not before? -->

## Why

<!-- Link the issue: "Closes #123". If there is no issue, say what prompted this. -->

## How it was checked

<!-- Tick what you ran. Paste the seed if a specific flight shows the change. -->

- [ ] `npm run check` passes (format, lint, typecheck, unit tests, config, build)
- [ ] `npm run e2e` passes
- [ ] New behaviour in `src/sim` has a test

## Replays and guardrails

<!-- Delete the lines that do not apply. -->

- Changes the order of work in `step()` or how many random numbers are drawn: yes / no.
  If yes, every seeded replay changes; say so here.
- Changes a guardrail (`.coderabbit.yaml`, `.github/`, lint, TypeScript or test config, `rules/`,
  `AGENTS.md`): yes / no. If yes, say which and why.
