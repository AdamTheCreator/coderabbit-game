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
- **Input** arrives only as the `Controls` argument: stick, throttle lever, trigger and missile
  button.
- **Output** is the changed world, plus a list of events (`shot`, `hit`, `shield-hit`,
  `destroyed`, `missile-launched`, `missile-spent`, `pickup-dropped`, `pickup-taken`,
  `wave-started`, `wave-cleared`) that `step()` returns for the renderer and HUD. Events are not
  stored in the world.

### Order of a step

The order is part of the game's behaviour. Changing it, or the number of random numbers drawn,
changes every seeded replay.

1. The player's jet flies and fires, with the airframe and the cannon its boosts give it, and
   sends a missile if the missile button went down this tick. Then the boosts' timers run down.
2. Each bandit thinks, flies and fires, in the order they appear in the world.
3. Cannon rounds that were already in the air move, and hits are resolved. A round fired in step 1
   or 2 waits at the muzzle and starts moving on the next tick.
4. Missiles that were already in the air fly, and hits are resolved. A missile sent in step 1
   waits on its rail in the same way.
5. Collisions between the player and bandits are resolved.
6. Pickups: the jet collects those it has reached, and those that have floated too long sink.
7. Destroyed bandits are removed. If that was the last one, the wave is complete. Then each of
   them may leave a pickup where it went down.
8. Waves: bandits left far behind are brought back; the next wave counts down or arrives.
9. `tick` goes up by one.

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
inputs: `stallSpeed <= speed <= maxSpeed` and `|turnRate| <= turnRateLimit(speed)`. The limit is
that of the airframe the jet flew that step with: when the agility boost runs out in the middle of
a turn, the very next step brings the jet back inside the plain airframe's limit.

### Combat

- **Cannon.** A gun has one barrel or more, and a shot is a round from each, every one with its
  own small aiming error. A round is a point with a velocity and a lifetime in ticks. It flies
  straight, and can only hit the other side. A round covers about as much ground in one tick as
  its target is wide, and the target moves too. So a hit is tested against the whole of both paths
  that tick, not just where they end: the round's path as seen from the target, which makes the
  target a circle standing still. With several bandits on its path, a round hits the first one it
  reaches.
- **Hull.** Each hit costs one hull point. The player has five and a bandit three. Clearing a wave
  repairs one of the player's.
- **Pickups.** A destroyed bandit leaves a pickup three times in ten, and the last bandit of a wave
  always does. It floats where the bandit went down and sinks after 14 seconds; the jet collects it
  by flying within `PICKUP_REACH` of it. A repair gives back two hull points. Armour adds a hull
  point for the rest of the flight, up to eight. A shield takes the next three points of damage,
  from rounds or a collision, before the hull takes any; a second shield tops the first up. The
  kind is drawn by weight from those the jet has a use for at that moment, after the wave's own
  repair has been paid. Nothing is left once the player is destroyed.
- **Boosts.** Two kinds of pickup lend the jet something for 12 seconds. The twin cannon
  (`TWIN_GUN`) is the same cannon with two barrels, one each side of the nose, so it fires twice
  the rounds at the same rate. Agility (`AGILE_AIRFRAME`) is the same jet with a tighter circle, a
  faster roll and less speed lost in a turn. The jet keeps the ticks left of each in
  `player.boosts`, and `playerGun` and `playerAirframe` (`src/sim/boosts.ts`) say what it has at
  that moment. A boost collected on one tick is used from the next, for exactly as many ticks as it
  lasts. Collecting one that is running starts it again from full; the time left is not added. A
  boost is in the draw only if the jet does not have it, or has used at least half of it. Boosts
  are the rarest pickups, because each one in the draw is a repair or a shield that is not. A jet
  that is destroyed loses them.
- **Missiles.** The jet takes off with two and can carry four; a pickup adds two, and is in the
  draw only while there is room for one more. A missile leaves on the tick the button goes down,
  from alternate wings, so a held button sends one and no more. It needs a bandit to go after: with
  none in the sky it stays on its rail. It goes for the bandit it can reach soonest, counting the
  time to turn towards it as well as the time to fly there, and leaves a bandit that another
  missile is chasing to that missile, unless every bandit has one (`chooseTarget` in
  `src/sim/missiles.ts`). A missile leaves at the jet's speed, gathers speed, and turns towards its
  bandit no faster than `MISSILE.turnRate`. It destroys the first bandit that comes within
  `MISSILE.fuse` of it, whatever hull that bandit has left and whether or not it was the one being
  chased; like a round, it is tested against the whole of both paths that tick. If its bandit is
  destroyed first it goes for another. Its motor burns for four seconds, and then it falls away.
  Every missile in the air falls away when the jet is destroyed, so the score cannot change once
  the flight is over.
- **Collisions.** A bandit whose centre comes within `RAM_DISTANCE` of the player's is destroyed
  and costs the player two hull points.
- **Waves.** Wave _n_ has _n_ bandits, up to a limit. The first arrives from somewhere behind the
  player and the rest are spread round from there, all off screen. The player's jet is the faster,
  so a bandit left far behind is brought back in ahead of the player: running away never ends the
  fight.
- **After the player is destroyed** the world keeps stepping, so the scene can play out. The wreck
  no longer flies, fires or sends missiles, and no more waves arrive.

### Bandits

A bandit is in one of two modes (`src/sim/ai.ts`):

- **attack:** turn to aim at where the player will be when a round arrives, and fire short bursts
  when lined up and in range.
- **extend:** when it gets too close to shoot, or is about to collide, fly past and away to open
  the range, then turn back in. Without this, bandits and player would circle each other forever.

Both bandits and the built-in pilot avoid collisions the same way: work out where the other
aircraft will be at the moment the two are closest (`passing` in `src/sim/flight.ts`), and turn
away from that side. Turning away from where the other aircraft is now is not enough: on crossing
courses it steers the two together. Nor is a straight line enough for an aircraft that is turning:
one whose nose points away may be curving back across the path. When a straight line says the two
are moving apart, `passing` follows the other aircraft round its turn for up to a second to see
whether it comes back.

The built-in pilot (`src/sim/autopilot.ts`) is a pure function from the world to `Controls`. It
flies the title-screen demo and the automated tests, through exactly the interface a player has.
It goes for a pickup the jet has a use for when the sky is clear, or when the pickup is much nearer
than any bandit. A pickup inside the jet's own turning circle cannot be reached by turning towards
it, so the pilot flies straight on until it is outside the circle, and turns then. It takes that
circle from the airframe the jet has at that moment, which is smaller with the agility boost.

It keeps its missiles for when it is outnumbered. With two bandits or more in the sky it sends one
at a bandit that is close and has no missile after it, pressing the button afresh for each, as a
player must. Its cannon then goes for a bandit that no missile is chasing, so the two are not
spent on the same one.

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

Explosions, sparks and muzzle flashes (`src/render/effects.ts`) work the same way. An effect is
only "what happened, where, on which tick", taken from the events `step()` returns. Each frame,
every particle's position is worked out from the effect's age, with `hash2` for scatter. So there
is no per-particle state, effects freeze when the game is paused, and they look the same at any
frame rate.

Pickups, the shield round the jet and the rings that time its boosts (`src/render/pickups.ts`) are
drawn straight from the world and the time: a pickup's age is its lifetime less the ticks it has
left, and a boost's ring is the share of its ticks that are left, so nothing is stored for them
either.

Missiles (`src/render/missiles.ts`) are drawn from the world as well. The flare as a motor lights
is worked out from how much of its burn is left. A missile's smoke is a trail like a jet's, kept by
the missile's id for a moment after the missile has gone so that it can fade out
(`createTrailSet` in `src/render/trails.ts`, which keeps the bandits' trails the same way). A
bandit that a missile is chasing is marked with four corners in the colour of the missile pickup.

Bandits that are off screen are marked with a red chevron at the screen edge, and pickups with a
diamond in their own colour (`src/render/markers.ts`).

## App modes

`src/game/app.ts` keeps the app's mode separate from the world's state:

| Mode      | Simulation               | Who flies                     |
| --------- | ------------------------ | ----------------------------- |
| `title`   | Runs, as a demo          | The built-in pilot            |
| `playing` | Runs                     | The player, or `?autopilot=1` |
| `paused`  | Frozen                   | Nobody                        |
| `over`    | Runs, behind the results | Nobody: the jet was shot down |

When the demo pilot is shot down, a new demo starts a few seconds later.

## Testing

| Kind    | Where                                     | What it proves                                                                |
| ------- | ----------------------------------------- | ----------------------------------------------------------------------------- |
| Unit    | `src/**/*.test.ts`                        | The rules of the simulation; determinism; invariants under random input       |
| Browser | `e2e/`                                    | The built game starts, flies, fights, ends and replays, and reports no errors |
| Static  | ESLint, two TypeScript projects, ast-grep | The layering and determinism rules above                                      |

Simulation tests build their worlds with the helpers in `src/sim/testing.ts`: an empty sky where no
wave arrives by itself, and a bandit, a pickup or a missile to put in it.

One browser test flies the same seed twice with no input and checks that the jet is shot down in
exactly the same place both times. That is the replay contract, checked through the real loop.

`window.__ALERT_FIVE__` gives tests `seed()`, `mode()` and `state()` (a deep copy of the world).
It cannot change the game.
