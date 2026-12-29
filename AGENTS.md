# AGENTS.md

Rules for anyone changing this repository: coding agents, the CodeRabbit reviewer, and people.
CodeRabbit reads this file as a code guideline and reviews pull requests against it.

Alert Five is a top-down jet combat game for the browser. It is also a testbed for an agentic
development factory: coding agents write the changes, CodeRabbit reviews, triages and verifies them.
See [docs/FACTORY.md](docs/FACTORY.md) for how the loops work and [docs/ROADMAP.md](docs/ROADMAP.md)
for where the project is.

## Commands

| Command                       | What it does                                                        |
| ----------------------------- | ------------------------------------------------------------------- |
| `npm ci`                      | Install dependencies                                                |
| `npm run dev`                 | Dev server at <http://localhost:5173>                               |
| `npm run check`               | Format check, lint, typecheck, unit tests, CodeRabbit config, build |
| `npm test`                    | Unit tests (Vitest)                                                 |
| `npm run e2e`                 | Browser tests against the production build (Playwright, Chromium)   |
| `npm run format`              | Fix formatting (Prettier)                                           |
| `npm run validate:coderabbit` | Check `.coderabbit.yaml` against CodeRabbit's schema                |

Before you push: `npm run check` and `npm run e2e` must both pass.

## Layout

```text
src/sim/      The simulation. Deterministic, no browser APIs. All gameplay rules live here.
src/game/     Fixed-step loop, URL options, app modes (title, playing and so on), debug hook.
src/input/    Keyboard to Controls.
src/render/   Canvas drawing. Reads the World, never changes it.
src/ui/       HUD and screens, as page elements.
e2e/          Browser tests.
rules/        ast-grep rules that CodeRabbit runs during review.
scripts/      Repository tooling.
docs/         Architecture, factory, roadmap, backlog.
```

Tests sit next to the code they test, as `<name>.test.ts`. Helpers shared by several test files
live beside them: `testing.ts` under `src/`, `support.ts` under `e2e/`.

## Architecture rules

These are enforced by ESLint, by a second TypeScript project (`tsconfig.sim.json`, which has no DOM
types), by the ast-grep rules in `rules/`, and by CodeRabbit. Do not work around them.

1. **`src/sim` is deterministic.** The same seed and the same sequence of `Controls` must produce
   the same `World`, bit for bit, on any machine.
   - No `Math.random`. Use the seeded generator in `src/sim/rng.ts`, drawing from `world.rng`.
   - No `Date`, `performance`, timers, or any browser or Node API.
   - No imports from `src/render`, `src/ui`, `src/input` or `src/game`.
2. **The World is plain data.** Numbers, strings, booleans, arrays and plain objects only. No
   classes, `Map`, `Set` or functions. `JSON.parse(JSON.stringify(world))` must give back a world
   that continues identically.
3. **No hidden state.** Nothing mutable at module level in `src/sim`. Everything the simulation
   remembers is in the `World` passed to `step()`.
4. **Fixed time step.** The simulation advances only by `step(world, controls)`, which is exactly
   `DT` (1/60 s). Frame rate must never change what happens.
5. **Controls are the only way in.** Code outside `src/sim` influences the world only through the
   `Controls` it passes to `step()`.
6. **Rendering only reads.** `src/render` and `src/ui` never change the `World` and never draw from
   `world.rng`. Scenery randomness uses `hash2` in `src/render/hash.ts`.
7. **Replays are a contract.** Changing the order of work inside `step()`, or how many random
   numbers are drawn, changes every seeded replay. That is allowed, but say so in the pull request.
8. **The HUD is made of page elements**, not canvas pixels, so people, screen readers and tests can
   read it. Keep `data-testid` values stable.
9. **No runtime dependencies.** The game ships with none. Adding one needs a reason in the pull
   request.

## Testing rules

- Every change in behaviour under `src/sim` comes with a test.
- Prefer invariants and properties (determinism, limits that are never exceeded, symmetry) over
  golden numbers that break whenever a constant is tuned.
- Random test input comes from the seeded generator, with a fixed seed.
- Browser tests read the game through `window.__ALERT_FIVE__` and page elements, never pixels.
  Poll with `expect.poll`; do not sleep. Every browser test asserts the page reported no errors.

## Testing hooks

- `?seed=<text>` fixes the world. Plain numbers are used as they are; other text is hashed.
- `?autopilot=1` skips the title screen and lets the built-in pilot fly.
- `?timescale=<1..16>` fast-forwards the simulation.
- `window.__ALERT_FIVE__` is a read-only debug hook: `seed()`, `mode()`, and `state()`, which
  returns a deep copy of the `World`. It must stay read-only.

## Pull requests

- One topic per pull request. Small is better: CodeRabbit reviews faster and finds more.
- Title in Conventional Commits form: `type(scope): summary`, 72 characters or fewer.
  Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `chore`, `ci`, `build`.
  Scopes: `sim`, `render`, `ui`, `input`, `game`, `factory`, `deps`.
- Fill in the pull request template. Link the issue with `Closes #<number>`.
- Never commit secrets. The game needs none.

## Working with CodeRabbit's review

- Read every finding. Fix it, or reply on the thread with a concrete reason why it does not apply.
  Do not resolve a thread without doing one or the other.
- Never make a check pass by weakening it. Do not loosen `.coderabbit.yaml`, the lint or TypeScript
  configuration, `rules/`, the CI workflow or this file in order to get a change through. If a rule
  is wrong, change the rule in its own pull request and explain why.
- Do not use `@coderabbitai approve` or `@coderabbitai resolve` to skip a review.
- A reply to a review comment can teach CodeRabbit a lasting preference. Only state project rules
  that are written in this file or agreed with the maintainer.

## Guardrail files

Change these only when the task is explicitly about them, and say so in the pull request:

`.coderabbit.yaml`, `.coderabbit/`, `.github/`, `rules/`, `scripts/`, `eslint.config.js`,
`tsconfig*.json`, `playwright.config.ts`, `vite.config.ts`, `AGENTS.md`, `CLAUDE.md`.
