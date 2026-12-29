/** Height of the visible world, in world units, on the screen's shorter side. */
export const VIEW_SPAN = 800;

/** Sharpest canvas backing scale we draw at. Higher costs fill rate for little gain. */
export const MAX_PIXEL_RATIO = 2;

/** What the camera sees this frame. */
export interface View {
  /** Canvas size in CSS pixels. */
  width: number;
  height: number;
  /** Canvas backing pixels per CSS pixel. */
  pixelRatio: number;
  /** CSS pixels per world unit. */
  scale: number;
  /** World position at the centre of the screen. */
  camX: number;
  camY: number;
}

/** A rectangle in the coordinates of one scenery layer. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Points the canvas at one depth layer, so drawing can use that layer's own
 * coordinates.
 *
 * `parallax` is how fast the layer slides past compared with the aircraft:
 * 1 is the aircraft's own plane, less than 1 is further below (the sea),
 * more than 1 is closer to the camera (high cloud). `driftX` slides the
 * whole layer sideways, which is how clouds move with the wind.
 */
export function useLayer(
  ctx: CanvasRenderingContext2D,
  view: View,
  parallax: number,
  driftX = 0,
): void {
  const k = view.pixelRatio * view.scale;
  ctx.setTransform(
    k,
    0,
    0,
    k,
    view.pixelRatio * (view.width / 2) - (view.camX * parallax - driftX) * k,
    view.pixelRatio * (view.height / 2) - view.camY * parallax * k,
  );
}

/** Draw in CSS pixels, with (0, 0) at the top left of the screen. */
export function useScreen(ctx: CanvasRenderingContext2D, view: View): void {
  ctx.setTransform(view.pixelRatio, 0, 0, view.pixelRatio, 0, 0);
}

/** The part of a layer that is on screen, grown by `margin` on every side. */
export function layerBounds(view: View, parallax: number, margin: number, driftX = 0): Bounds {
  const halfWidth = view.width / (2 * view.scale);
  const halfHeight = view.height / (2 * view.scale);
  const centreX = view.camX * parallax - driftX;
  const centreY = view.camY * parallax;
  return {
    left: centreX - halfWidth - margin,
    right: centreX + halfWidth + margin,
    top: centreY - halfHeight - margin,
    bottom: centreY + halfHeight + margin,
  };
}

/** Calls `visit` for every grid cell of `cellSize` that touches `bounds`. */
export function forEachCell(
  bounds: Bounds,
  cellSize: number,
  visit: (ix: number, iy: number) => void,
): void {
  const x0 = Math.floor(bounds.left / cellSize);
  const x1 = Math.floor(bounds.right / cellSize);
  const y0 = Math.floor(bounds.top / cellSize);
  const y1 = Math.floor(bounds.bottom / cellSize);
  for (let iy = y0; iy <= y1; iy++) {
    for (let ix = x0; ix <= x1; ix++) {
      visit(ix, iy);
    }
  }
}
