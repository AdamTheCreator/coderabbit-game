# Backlog

Work waiting to become GitHub issues. In step 3 of the [roadmap](ROADMAP.md) these are filed as
issues so CodeRabbit can enrich, label and plan them. After that, the issue tracker is the source
of truth and this file is retired.

Each item states what "done" looks like, because a reviewer (human or CodeRabbit) can only check a
change against something observable.

## Gameplay

### Bandits and a cannon

_In progress on `feat/bandits-and-cannon`; this is the first reviewed pull request._

Enemy jets that hunt the player, a cannon to shoot them with, waves and a score.

- Space fires the cannon; rounds travel in a straight line and expire.
- Bandits arrive in waves, pursue the player, and fire when lined up.
- Hits, kills, the wave number and the score show on the HUD.
- The flight ends when the player's hull reaches zero; Enter starts a new one.
- `?autopilot=1` plays a full flight, so tests can exercise combat.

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
- Later waves mix types.

### Difficulty curve

- Waves get harder at a rate that keeps a new player alive for about two minutes and a good one
  for about ten. Tune with numbers in `src/sim/config.ts`, backed by autopilot statistics.

## Feel

### Sound

- Engine tone that follows the throttle, cannon fire, hits, explosions, a stall warning.
- Generated with the Web Audio API; no audio files.
- `M` mutes; the choice is remembered.

### Screen shake and hit feedback

- Brief shake and flash when the player is hit; respects `prefers-reduced-motion`.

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
