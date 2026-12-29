# Alert Five

A top-down jet combat game for the browser, and a testbed for building software with an agentic
factory: coding agents write the changes, and [CodeRabbit](https://www.coderabbit.ai) reviews,
triages, verifies and maintains them.

"Alert five" is the readiness state where a fighter sits fuelled and armed, able to launch within
five minutes.

## Play

```bash
npm ci
```

```bash
npm run dev
```

Open <http://localhost:5173>.

| Key                | Action               |
| ------------------ | -------------------- |
| `A` `D` or `←` `→` | Turn                 |
| `W` `S` or `↑` `↓` | Throttle             |
| `Space`            | Fire the cannon      |
| `F`                | Send a missile       |
| `P` or `Esc`       | Pause                |
| `Enter`            | Launch, or fly again |

Bandits arrive in waves: one at first, then one more each wave, up to eight. Each makes a firing
pass, breaks away and comes back. Red chevrons at the edge of the screen point at bandits you
cannot see. Your hull takes five hits, and clearing a wave repairs one. A collision destroys the
bandit and costs you two.

A bandit you shoot down may leave a pickup where it fell, and the last bandit of a wave always
does. Fly through it before it sinks. Diamonds at the edge of the screen point at pickups you
cannot see.

| Pickup             | What it does                                          |
| ------------------ | ----------------------------------------------------- |
| Repair (green)     | Gives back two hull points                            |
| Armour (gold)      | Adds a hull point for the rest of the flight, up to 8 |
| Shield (blue)      | Takes the next three hits in place of the hull        |
| Twin cannon (pink) | For 12 seconds every shot is two rounds, side by side |
| Agility (violet)   | For 12 seconds the jet turns tighter and faster       |
| Missiles (lime)    | Two more missiles, up to the four the jet can carry   |

The twin cannon and agility are boosts. While one runs, the HUD shows the seconds it has left and a ring round the
jet runs down like a clock. Collecting a boost you already have starts it again from full.

You are only left pickups your jet has a use for: no repair while the hull is whole, no boost you
have more than half of left, and no missiles while the rails are full.

The jet takes off with two missiles. `F` sends one after the bandit it can reach soonest, and a
missile destroys the bandit it reaches, whatever hull that bandit has left. One press sends one
missile: to send the next, let go and press again. With no bandit in the sky a missile stays on its
rail. A bandit that a missile is chasing is marked with four corners, and a second missile goes for
a bandit that has none after it.

Flying is about energy. The jet turns best at its corner speed (260 kt). Faster and the airframe's
g limit widens the turn; slower and the wing runs out of lift. A hard turn costs speed, so a long
turning fight ends slow.

### URL options

| Option         | Effect                                                        |
| -------------- | ------------------------------------------------------------- |
| `?seed=42`     | Fixes the world, so a flight can be replayed. Any text works. |
| `?autopilot=1` | Skips the title screen; the built-in pilot flies.             |
| `?timescale=8` | Fast-forwards the simulation (1 to 16).                       |

The pause screen and the "shot down" screen show the seed of the flight. Quote it in bug reports.

## Develop

```bash
npm run check
```

```bash
npm run e2e
```

`check` runs formatting, lint, typecheck, unit tests, the CodeRabbit config check and the build.
`e2e` runs browser tests against the production build.

The one rule that shapes everything: `src/sim` is a deterministic simulation with no browser APIs.
The same seed and the same inputs always give the same result. That is what lets coding agents and
CodeRabbit test the game without a human watching. The full set of rules is in
[AGENTS.md](AGENTS.md).

## The factory

| Document                                     | What it covers                                               |
| -------------------------------------------- | ------------------------------------------------------------ |
| [docs/FACTORY.md](docs/FACTORY.md)           | The build, triage and maintenance loops, and the guardrails  |
| [docs/ROADMAP.md](docs/ROADMAP.md)           | The step-by-step plan, and what each step teaches            |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the game is put together                                 |
| [docs/BACKLOG.md](docs/BACKLOG.md)           | Features waiting to become issues                            |
| [AGENTS.md](AGENTS.md)                       | Rules for coding agents and for the reviewer                 |
| [.coderabbit.yaml](.coderabbit.yaml)         | CodeRabbit's configuration, with the reason for each setting |
