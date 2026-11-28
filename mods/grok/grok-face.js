import { Container, Skin } from 'piu/MC';
import { Shape } from 'piu/shape';
import { Outline } from 'commodetto/outline';
import { grokFrame, eyeContour } from 'grok-geometry';

const background = new Skin({ fill: '#ffffff' });
const bodySkin = new Skin({ fill: '#000000' });
const eyeSkin = new Skin({ fill: '#ffffff' });

function outline(contour) {
  const path = new Outline.FreeTypePath();
  for (const command of contour) {
    const [op, ...points] = command;
    if (op === 'M') path.beginSubpath(...points);
    else if (op === 'L') path.lineTo(...points);
    else if (op === 'C') path.cubicTo(...points);
    else if (op === 'Z') path.endSubpath();
  }
  return Outline.fill(path);
}

function clippedOutline(contour) {
  let minX = 320;
  let minY = 240;
  let maxX = 0;
  let maxY = 0;
  for (const [, ...points] of contour) {
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]);
      maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]);
      maxY = Math.max(maxY, points[i + 1]);
    }
  }
  const left = Math.floor(minX) - 1;
  const top = Math.floor(minY) - 1;
  const width = Math.ceil(maxX) - left + 1;
  const height = Math.ceil(maxY) - top + 1;
  const shifted = contour.map(([op, ...points]) => [
    op,
    ...points.map((value, i) => value - (i % 2 ? top : left)),
  ]);
  return {
    coordinates: { left, top, width, height },
    path: outline(shifted),
  };
}

export function createGrokFace(onTap, onGaze = () => {}) {
  const parts = [bodySkin, eyeSkin, eyeSkin].map(
    skin => new Shape(null, { left: 0, top: 0, width: 1, height: 1, clip: true, skin }),
  );
  const previous = [];
  const view = new Container(null, {
    left: 0,
    top: 0,
    width: 320,
    height: 240,
    active: true,
    skin: background,
    contents: parts,
    Behavior: class extends Behavior {
      get preservePositionOnSwap() { return false; }
      onTouchBegan(content, id, x, y, ticks) {
        content.captureTouch(id, x, y, ticks);
        onGaze((x - 160) / 110, (y - 132) / 70, true);
      }
      onTouchMoved(_content, _id, x, y) {
        onGaze((x - 160) / 110, (y - 132) / 70, true);
      }
      onTouchEnded(_content, _id, x, y) {
        onGaze(0, 0, false);
        if (x >= 0 && x < 320 && y >= 0 && y < 240) onTap();
      }
      onTouchCancelled() {
        onGaze(0, 0, false);
      }
      // The custom face owns its rendering; the Host may still distribute face state.
      onFaceUpdate() {}
    },
  });

  return {
    view,
    render(state, time, age, gaze) {
      const frame = grokFrame(state, time, age, gaze);
      const contours = [frame.body, ...frame.eyes.map(eyeContour)];
      for (let i = 0; i < parts.length; i++) {
        const key = JSON.stringify(contours[i]);
        if (previous[i] === key) continue;
        const { coordinates, path } = clippedOutline(contours[i]);
        parts[i].coordinates = coordinates;
        parts[i].fillOutline = path;
        previous[i] = key;
      }
    },
  };
}
