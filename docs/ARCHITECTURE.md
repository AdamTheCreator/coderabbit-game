# Architecture

How Alert Five is put together, and why. The rules that follow from this are in
[AGENTS.md](../AGENTS.md); this page explains the reasoning.

## The idea

Coding agents and an automated reviewer build this game. Neither can look at a screen and judge
whether a dogfight feels right. So the game is built so that a machine can check it:

- All gameplay is in a **simulation that is a pure function of its inputs**. Give it the same seed
  and the same pilot inputs and it produces exactly the same world. Tests can state facts about it.
- Everything a player sees that matters is **readable without pixels**: the HUD is made of page
  elements, and a read-only debug hook exposes the simulation state.
- Any flight can be **replayed** from its seed, so a bug report is reproducible.

## Layers

```text
            keyboard                     requestAnimationFrame
               |                                  |
          src/input  --Controls-->  src/game (fixed-step loop, app modes)
                                          |
                               step(world, controls)
                                          v
                                     src/sim  (deterministic, no browser APIs)
                                          |
                                     World (plain data)
                                     /            \
                              src/render        src/ui
                              (canvas)          (HUD, screens)
```

| Layer        | Knows about            | Must not                                             |
| ------------ | ---------------------- | ---------------------------------------------------- |
| `src/sim`    | Nothing but itself     | Touch the browser, the clock or `Math.random`        |
| `src/game`   | Everything             | Contain gameplay rules                               |
| `src/input`  | `Controls`             | Read or change the `World`                           |
| `src/render` | The `World`, read-only | Change the `World` or draw from its random generator |
| `src/ui`     | The `World`, read-only | Change the `World`                                   |

Dependencies point one way: everything may import from `src/sim`; `src/sim` imports from nothing
else.

## The simulation

`step(world, controls)` advances the world by exactly `DT` = 1/60 s and mutates it in place.

- **State** is one `World` object of plain data. It can be copied with `JSON`, compared, and
  serialised. The random generator's state is a single integer stored in the world.
- **Time** is `world.tick`. There is no wall clock.
- **Randomness** comes from `world.rng`, a seeded mulberry32 generator.
- **Input** arrives only as the `Controls` argument: stick and throttle lever.

### Flight model

Simple enough to reason about, with one property that makes dogfights interesting: turning is a
trade between speed and turn rate.

- The best turn rate a jet can hold at speed `v` is
  `min(maxTurnRate * v / cornerSpeed, maxTurnRate * cornerSpeed / v)`.
  Below corner speed the wing runs out of lift. Above it the airframe's g limit takes over. The
  two meet at corner speed, where the turn is best.
- Speed changes by `thrust - drag - induced drag`. Drag grows with speed squared and equals full
  thrust at top speed. Induced drag grows with turn rate squared, so hard turns cost speed.
- Turn rate builds up and relaxes at a fixed rate instead of snapping, which gives the jet weight.
- Speed never drops below stall speed: this is a game, and a spin would not be fun from above.

After every step two things hold, and the tests check them over tens of thousands of random
inputs: `stallSpeed <= speed <= maxSpeed` and `|turnRate| <= turnRateLimit(speed)`.

## The loop

`src/game/loop.ts` turns uneven frame times into a whole number of fixed steps, carrying the
leftover time forward. A 144 Hz display and a 30 Hz one run the same number of steps per second.
The renderer draws moving things a fraction of a step ahead (`alpha`), so motion is smooth at any
refresh rate without the simulation knowing about frames. A long gap, such as a hidden tab, is
dropped rather than replayed at high speed.

## Rendering

The canvas is redrawn every frame in depth layers that slide at different rates, which is what
makes the jet look high above the sea: sea and islands slowest, then low cloud, then the aircraft,
then high cloud on top.

Scenery is placed by hashing grid coordinates (`hash2`). It is the same every frame, needs no
stored state, and never touches the simulation's random generator.

## App modes

`src/game/app.ts` keeps the app's mode separate from the world's state:

| Mode      | Simulation          | Who flies                     |
| --------- | ------------------- | ----------------------------- |
| `title`   | Runs, as a backdrop | The built-in pilot            |
| `playing` | Runs                | The player, or `?autopilot=1` |
| `paused`  | Frozen              | Nobody                        |

## Testing

| Kind    | Where                                     | What it proves                                                          |
| ------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| Unit    | `src/**/*.test.ts`                        | The rules of the simulation; determinism; invariants under random input |
| Browser | `e2e/`                                    | The built game starts, answers the controls, pauses, reports no errors  |
| Static  | ESLint, two TypeScript projects, ast-grep | The layering and determinism rules above                                |

`window.__ALERT_FIVE__` gives tests `seed()`, `mode()` and `state()` (a deep copy of the world).
It cannot change the game.
