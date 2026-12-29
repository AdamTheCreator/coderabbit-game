import { describe, expect, it } from 'vitest';
import { createRng, nextRange } from '../sim/rng';
import { MARKER_INSET, edgeMarker } from './markers';
import type { View } from './view';

const view: View = { width: 1200, height: 800, pixelRatio: 1, scale: 1, camX: 500, camY: -200 };

describe('edgeMarker', () => {
  it('needs no marker for something on screen', () => {
    expect(edgeMarker(view, view.camX, view.camY)).toBeNull();
    expect(edgeMarker(view, view.camX + 590, view.camY - 390)).toBeNull();
  });

  it('marks something off to the right at the right-hand edge, pointing right', () => {
    const marker = edgeMarker(view, view.camX + 2000, view.camY);
    expect(marker).toEqual({ x: 1200 - MARKER_INSET, y: 400, angle: 0, distance: 2000 });
  });

  it('marks something straight above at the top edge, pointing up', () => {
    const marker = edgeMarker(view, view.camX, view.camY - 900);
    expect(marker?.x).toBeCloseTo(600, 9);
    expect(marker?.y).toBeCloseTo(MARKER_INSET, 9);
    expect(marker?.angle).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('takes the zoom level into account', () => {
    const zoomed: View = { ...view, scale: 2 };
    // 400 u to the right is 800 px at this zoom: off a screen that is 600 px to the edge.
    expect(edgeMarker(view, view.camX + 400, view.camY)).toBeNull();
    expect(edgeMarker(zoomed, view.camX + 400, view.camY)?.distance).toBeCloseTo(400, 9);
  });

  it('always puts the marker inside the screen, on the line towards the target', () => {
    const rng = createRng(5);
    for (let i = 0; i < 2000; i++) {
      const x = view.camX + nextRange(rng, -4000, 4000);
      const y = view.camY + nextRange(rng, -4000, 4000);
      const marker = edgeMarker(view, x, y);
      if (!marker) {
        expect(Math.abs(x - view.camX)).toBeLessThanOrEqual(600);
        expect(Math.abs(y - view.camY)).toBeLessThanOrEqual(400);
        continue;
      }
      expect(marker.x).toBeGreaterThanOrEqual(MARKER_INSET - 1e-6);
      expect(marker.x).toBeLessThanOrEqual(1200 - MARKER_INSET + 1e-6);
      expect(marker.y).toBeGreaterThanOrEqual(MARKER_INSET - 1e-6);
      expect(marker.y).toBeLessThanOrEqual(800 - MARKER_INSET + 1e-6);

      const towardsTarget = Math.atan2(y - view.camY, x - view.camX);
      expect(marker.angle).toBeCloseTo(towardsTarget, 9);
      expect(Math.atan2(marker.y - 400, marker.x - 600)).toBeCloseTo(towardsTarget, 9);
    }
  });
});
