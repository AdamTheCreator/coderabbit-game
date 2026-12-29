# Backlog

Work waiting to become GitHub issues. In step 3 of the [roadmap](ROADMAP.md) these are filed as
issues so CodeRabbit can enrich, label and plan them. After that, the issue tracker is the source
of truth and this file is retired.

Each item states what "done" looks like, because a reviewer (human or CodeRabbit) can only check a
change against something observable.

## Gameplay

### Bandits lead a turning target

Bandits aim at where the player would be if it flew straight. A player who holds a hard turn is
rarely hit: over 40 seeds, a pilot who only circles and fires lasts about 165 seconds without
going after a single pickup. That is longer than the built-in pilot, which fights and collects,
and lasts about 135.

- A bandit's aim allows for the player's current turn.
- Circling is no longer the safest thing to do: a test shows a pilot who only circles is shot down
  sooner than the built-in pilot, on average over a fixed set of seeds.

### Should a collision score?

A collision destroys the bandit and counts as a kill, with full score, at a cost of two hull
points. Decide whether that is right, and write the decision down in `docs/ARCHITECTURE.md`.

### More pickups

Repair, armour, shield, the twin cannon and agility are in. Next:

- **Missiles.** A pickup gives a few missiles (see the next item), and a key launches one. The HUD
  shows how many are left.
- The built-in pilot uses what it collects, so the demo shows it and the tests exercise it.

### Heat-seeking missiles and flares

- A second weapon with limited ammunition that tracks a bandit within a seeker cone.
- Bandits can fire missiles too; the player can drop flares to break the lock.
- A lock tone or HUD cue before launch, and a warning when one is inbound.

### Afterburner and fuel

- Holding a key gives extra thrust and burns fuel much faster.
- Fuel shows on the HUD; at zero the engine drops to idle.
- A wave clear refuels part of the tank.

### Bandit variety

- At least two more types with different airframes and tactics, for example an agile ace and a
  slow, tough bomber that must be stopped before it leaves.
- Each type has its own outline. Today a bandit is the player's jet painted red.
- Later waves mix types.

### Difficulty curve

- Waves get harder at a rate that keeps a new player alive for about two minutes and a good one
  for about ten. Tune with numbers in `src/sim/config.ts`, backed by autopilot statistics.
- Starting point: over 40 seeds the built-in pilot lasts about 135 seconds, shoots down 19 bandits
  and reaches wave 6. With only repair, armour and shield to collect it lasted about 170 seconds
  and reached wave 7: a boost in the draw is a repair or a shield that is not, and a twin cannon
  clears a wave sooner, which brings the next, larger one sooner. Before pickups it lasted about
  75 seconds. A pilot who flies straight and never fires lasts about 35 seconds, and pickups do
  nothing for it.

## Feel

### Sound

- Engine tone that follows the throttle, cannon fire, hits, explosions, a stall warning.
- Generated with the Web Audio API; no audio files.
- `M` mutes; the choice is remembered.

## Controls and platforms

### Touch controls

- On a touch screen: a stick for turning, a slider for throttle, a fire button.
- The game is playable on a phone in landscape.

### Gamepad

- Left stick turns, triggers set throttle, a face button fires.

## Meta

### Flight recorder

- Records the seed and every tick's `Controls`. A recording replays the flight exactly.
- A recording can be exported as text and attached to a bug report.

### High scores

- The best ten scores are kept in the browser, with wave reached and date.

### Settings on the pause screen

- Volume, reduced motion, and a "new flight" button.

## Factory

### Publish the game

- Every merge to `main` deploys the build to GitHub Pages.
- A Content-Security-Policy that allows only the game's own files.

### Performance budget

- A test fails when one simulation step, at the largest wave, takes longer than a set budget.

### Dependency updates

- Dependency update pull requests arrive weekly and pass through the same review as any other.
