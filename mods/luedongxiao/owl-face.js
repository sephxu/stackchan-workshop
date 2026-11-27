import { Container, Skin } from 'piu/MC';
import { Shape } from 'piu/shape';
import { Outline } from 'commodetto/outline';
import { frameFor, palettes, screen } from 'owl-art';

const { width, height, left, top, side } = screen;
const roundWindow = Outline.fill(Outline.RoundRectPath(left, top, side, side, side * .22));
const skins = Object.fromEntries(Object.entries(palettes).map(([key, colors]) =>
  [key, Object.fromEntries(Object.entries(colors).map(([role, fill]) => [role, new Skin({ fill })]))]));

function appendEye({ ring, lower }, transform, path = new Outline.FreeTypePath()) {
  const [start, a, b, middle, c, d, end] = ring.map(transform);
  const [qx, qy] = transform(lower);
  path.beginSubpath(...start);
  path.cubicTo(...a, ...b, ...middle);
  path.cubicTo(...c, ...d, ...end);
  path.conicTo(qx, qy, ...start);
  path.endSubpath();
  return path;
}
const eyeOutline = (art, transform) => Outline.fill(appendEye(art, transform));
function maskCorners(art) {
  const points = [...art.ring, art.lower, ...art.pupil], xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs) - 4, y = Math.min(...ys) - 4;
  const r = Math.max(...xs) + 4, b = Math.max(...ys) + 4;
  return [[x,y],[r,y],[r,b],[x,b]];
}
function eyeMask(art, corners, transform) {
  const path = new Outline.FreeTypePath();
  path.beginSubpath(...transform(corners[0]));
  for (const point of corners.slice(1)) path.lineTo(...transform(point));
  path.endSubpath();
  return Outline.fill(appendEye(art, transform, path), Outline.EVEN_ODD_RULE);
}

function beakOutline(gape, transform) {
  const path = new Outline.FreeTypePath();
  const p = (x, y) => transform([x, y]);
  path.beginSubpath(...p(51.26, 49.75));
  path.conicTo(...p(53.79, 48.99), ...p(54.29, 47.22));
  path.conicTo(...p(55.30, 44.70), ...p(57.58, 45.96));
  path.conicTo(...p(60.86, 47.22), ...p(60.86, 54.29 - 3.4 * gape));
  path.endSubpath();
  if (gape > 0) {
    path.beginSubpath(...p(52.1 + gape * .6, 49.8 + gape * 1.9));
    path.conicTo(...p(57.1, 51.4 + gape * .8), ...p(60.86, 54.29 - gape * 1.7));
    path.lineTo(...p(60.86 - gape * 2.1, 54.29 + gape * 3.7));
    path.endSubpath();
  }
  return Outline.fill(path);
}

export function createFace({ onTap, onTarget, onTheme, partialPaint = false, fastPupils = false, tapSlop = 7 }) {
  const shape = () => new Shape(null, { left: 0, top: 0, width, height });
  const windowShape = shape(), beak = shape();
  windowShape.fillOutline = roundWindow;
  const eyes = Array.from({ length: 2 }, () => ({ lid: shape(), pupil: shape(), mask: fastPupils ? shape() : undefined }));
  const view = new Container(null, {
    left: 0, top: 0, width, height, active: true,
    contents: [windowShape, ...eyes.flatMap(({ lid, pupil, mask }) => mask ? [lid, pupil, mask] : [lid, pupil]), beak],
    Behavior: class extends Behavior {
      get preservePositionOnSwap() { return false; }
      onFaceUpdate() {}

      onTouchBegan(content, id, x, y, ticks) {
        if (this.contact) return;
        this.contact = { id, x, y, dragged: false };
        content.captureTouch(id, x, y, ticks);
        this.track(x, y);
      }

      onTouchMoved(_content, id, x, y) {
        if (this.contact?.id !== id) return;
        if (Math.hypot(x - this.contact.x, y - this.contact.y) > tapSlop) this.contact.dragged = true;
        this.track(x, y);
      }

      onTouchEnded(content, id, x, y) {
        const contact = this.contact;
        if (contact?.id !== id) return;
        this.release();
        if (contact.dragged || Math.hypot(x - contact.x, y - contact.y) > tapSlop ||
            x < 0 || x >= width || y < 0 || y >= height) return;
        if (x < left) onTheme();
        else if (x < left + side && y >= top && y < top + side) onTap();
        else content.bubble('onFaceTouch');
      }

      onTouchCancelled(_content, id) {
        if (this.contact?.id === id) this.release();
      }

      onUndisplayed() { this.release(); }
      track(x, y) { onTarget((x - 160) / 110, (y - 132) / 70, true); }
      release() {
        this.contact = undefined;
        onTarget(0, 0, false);
      }
    },
  });

  let theme = 'day', previousFrame;
  const outlines = new Map();
  function updatePart(part, points, transform, draw) {
    if (!partialPaint) { part.fillOutline = draw(transform); return; }
    const pixels = points.map(transform);
    const signature = JSON.stringify(pixels);
    if (outlines.get(part) === signature) return;
    outlines.set(part, signature);
    const xs = pixels.map(p => p[0]), ys = pixels.map(p => p[1]);
    const left = Math.floor(Math.min(...xs)) - 2, top = Math.floor(Math.min(...ys)) - 2;
    part.coordinates = { left, top, width: Math.ceil(Math.max(...xs)) - left + 2,
      height: Math.ceil(Math.max(...ys)) - top + 2 };
    part.fillOutline = draw(point => {
      const [x, y] = transform(point); return [x - left, y - top];
    });
  }
  function paintPalette() {
    const palette = skins[theme];
    view.skin = palette.background;
    windowShape.skin = palette.window;
    beak.skin = palette.ink;
    for (const { lid, pupil, mask } of eyes) {
      lid.skin = palette.ink;
      pupil.skin = palette.window;
      if (mask) mask.skin = palette.window;
    }
  }
  paintPalette();
  const quantize = value => Math.round(value * 60) / 60;
  const quantizeAim = ({ x, y, weight }) => ({ x: quantize(x), y: quantize(y), weight: quantize(weight) });
  return {
    view,
    toggleTheme() {
      theme = theme === 'day' ? 'night' : 'day';
      paintPalette();
      trace('[luedongxiao-theme] ' + theme + '\n');
    },
    render(state, gaze, head, wink) {
      const eyeAim = quantizeAim(gaze), headAim = quantizeAim(head);
      const signature = [state, eyeAim.x, eyeAim.y, eyeAim.weight, headAim.x, headAim.y, headAim.weight, quantize(wink)].join('/');
      if (signature === previousFrame) return;
      previousFrame = signature;
      const frame = frameFor(state, eyeAim, headAim, quantize(wink), fastPupils);
      for (const [i, { lid, pupil, mask }] of eyes.entries()) {
        const art = frame.eyes[i];
        updatePart(lid, [...art.ring, art.lower], frame.transform, transform => eyeOutline(art, transform));
        pupil.visible = art.pupil.length >= 3;
        if (pupil.visible) {
          updatePart(pupil, art.pupil, frame.transform,
            transform => Outline.fill(Outline.PolygonPath(...art.pupil.flatMap(transform))));
        }
        if (mask) {
          const corners = maskCorners(art);
          updatePart(mask, [...corners, ...art.ring, art.lower], frame.transform,
            transform => eyeMask(art, corners, transform));
        }
      }
      updatePart(beak, [[49, 42], [63, 42], [63, 60], [49, 60]], frame.transform,
        transform => beakOutline(frame.gape, transform));
    },
  };
}
