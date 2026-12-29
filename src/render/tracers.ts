import type { Bullet, Team } from '../sim/types';

/** Length of a tracer streak, as seconds of the round's flight. */
const STREAK_SECONDS = 0.022;

const PLAYER_TRACER = '#fff2b0';
const BANDIT_TRACER = '#ff7a5c';

function strokeTeam(
  ctx: CanvasRenderingContext2D,
  bullets: readonly Bullet[],
  lead: number,
  team: Team,
  color: string,
): void {
  const path = new Path2D();
  let any = false;
  for (const bullet of bullets) {
    if (bullet.team !== team) continue;
    const x = bullet.x + bullet.vx * lead;
    const y = bullet.y + bullet.vy * lead;
    path.moveTo(x - bullet.vx * STREAK_SECONDS, y - bullet.vy * STREAK_SECONDS);
    path.lineTo(x, y);
    any = true;
  }
  if (!any) return;

  ctx.strokeStyle = color;
  // A wide, faint pass for the glow, then the bright core.
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 5.5;
  ctx.stroke(path);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2;
  ctx.stroke(path);
}

/**
 * Draws every cannon round as a short streak. The two sides use different
 * colours so incoming fire can be told from outgoing at a glance.
 *
 * @param lead seconds past the last simulation step, so rounds move smoothly between steps
 */
export function drawTracers(
  ctx: CanvasRenderingContext2D,
  bullets: readonly Bullet[],
  lead: number,
): void {
  if (bullets.length === 0) return;
  ctx.lineCap = 'round';
  strokeTeam(ctx, bullets, lead, 'player', PLAYER_TRACER);
  strokeTeam(ctx, bullets, lead, 'bandit', BANDIT_TRACER);
}
