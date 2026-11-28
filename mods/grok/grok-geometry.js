// Original vector reconstruction of the black, two-eye Grok Bot character.
// Coordinates are centered around zero and transformed onto the device panel.
export const BODY_CONTOUR = [
  ['M', 0, -80],
  ['C', 44.1828, -80, 80, -44.1828, 80, 0],
  ['C', 80, 44.1828, 44.1828, 80, 0, 80],
  ['C', -44.1828, 80, -80, 44.1828, -80, 0],
  ['C', -80, -44.1828, -44.1828, -80, 0, -80],
  ['Z'],
];

const K = 0.55228475;

function transform(contour, cx, cy, sx = 1, sy = 1, angle = 0) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return contour.map(([op, ...points]) => {
    const result = [op];
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i] * sx;
      const y = points[i + 1] * sy;
      result.push(
        Math.round((cx + x * cos - y * sin) * 10) / 10,
        Math.round((cy + x * sin + y * cos) * 10) / 10,
      );
    }
    return result;
  });
}

function capsule(width, height) {
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(width, height) / 2;
  const k = r * K;
  return [
    ['M', x + r, y],
    ['L', x + width - r, y],
    ['C', x + width - r + k, y, x + width, y + r - k, x + width, y + r],
    ['L', x + width, y + height - r],
    ['C', x + width, y + height - r + k, x + width - r + k, y + height, x + width - r, y + height],
    ['L', x + r, y + height],
    ['C', x + r - k, y + height, x, y + height - r + k, x, y + height - r],
    ['L', x, y + r],
    ['C', x, y + r - k, x + r - k, y, x + r, y],
    ['Z'],
  ];
}

export function eyeContour(eye) {
  let contour;
  if (eye.kind === 'happy') {
    contour = [
      ['M', -13, 5],
      ['C', -10, -9, 10, -9, 13, 5],
      ['C', 12, 9, 8, 9, 7, 4],
      ['C', 4, -2, -4, -2, -7, 4],
      ['C', -8, 9, -12, 9, -13, 5],
      ['Z'],
    ];
  } else if (eye.kind === 'disturbed') {
    // Inner upper corners press down: a half-lidded glare, not a round pupil.
    const side = eye.baseX < 0 ? 1 : -1;
    contour = [
      ['M', -15, -8],
      ['C', -8, -8, 7, -1, 15, 2],
      ['L', 15, 5],
      ['C', 12, 13, -10, 13, -15, 5],
      ['C', -16, 1, -16, -4, -15, -8],
      ['Z'],
    ].map(([op, ...xy]) => [op, ...xy.map((value, i) => (i % 2 === 0 ? value * side : value))]);
  } else if (eye.kind === 'sleepy') {
    contour = capsule(24, 3.5);
  } else {
    contour = capsule(eye.width, Math.max(2.5, eye.height * eye.open));
  }

  if (!eye.projection) return transform(contour, eye.x, eye.y, 1, 1, eye.angle);
  return contour.map(([op, ...points]) => {
    const result = [op];
    for (let i = 0; i < points.length; i += 2) {
      result.push(...spherePoint(eye, points[i], points[i + 1]));
    }
    return result;
  });
}

function spherePoint(eye, localX, localY) {
  const { yaw, pitch, roll, cx, cy } = eye.projection;
  const x = eye.baseX + localX;
  const y = eye.baseY + localY;
  const z = Math.sqrt(Math.max(0, 79.5 ** 2 - x * x - y * y));
  const rx = x * Math.cos(yaw) + z * Math.sin(yaw);
  const rz = -x * Math.sin(yaw) + z * Math.cos(yaw);
  const ry = y * Math.cos(pitch) + rz * Math.sin(pitch);
  return [
    Math.round((cx + rx * Math.cos(roll) - ry * Math.sin(roll)) * 100) / 100,
    Math.round((cy + rx * Math.sin(roll) + ry * Math.cos(roll)) * 100) / 100,
  ];
}

export function grokFrame(state, time, age, gaze = { x: 0, y: 0 }) {
  let gx = state === 'sleepy' ? 0 : Math.max(-1, Math.min(1, gaze.x || 0));
  let gy = state === 'sleepy' ? 0 : Math.max(-1, Math.min(1, gaze.y || 0));
  const gazeLength = Math.hypot(gx, gy);
  if (gazeLength > 1) {
    gx /= gazeLength;
    gy /= gazeLength;
  }
  if (state === 'disturbed') {
    gx *= 0.16;
    gy *= 0.16;
  }

  // Reference: 116 px black circle, eyes roughly 14 x 31 px, separated by 36 px.
  // Scale that ratio to a 160 px circle and leave room for the Host AppBar.
  let cx = 160 + gx;
  let cy = 132 + gy * 0.4;
  const scaleX = 1;
  const scaleY = 1;
  let angle = 0;

  const blinkPhase = time % 4600;
  const blink = blinkPhase > 4380 ? Math.max(0.06, Math.abs(blinkPhase - 4490) / 110) : 1;
  let kind = 'capsule';
  const open = blink;
  let width = 18.8;
  let height = 42.5;

  if (state === 'happy') {
    kind = 'happy';
    cy -= Math.max(0, Math.sin(age / 280)) * 2;
  } else if (state === 'disturbed') {
    kind = 'disturbed';
    angle = Math.sin(age / 160) * 0.02;
    cx += Math.sin(age / 100) * 2.2 * Math.exp(-age / 900);
    width = 30;
    height = 21;
  } else if (state === 'sleepy') {
    kind = 'sleepy';
    cy += 2;
  }

  // The supplied GIF stays almost upright on the left and rolls ~35 deg on the
  // right. Limit diagonal travel so the eyes retain a visible black margin.
  const projection = { yaw: gx * 0.58, pitch: gy * 0.2, roll: -Math.max(0, gx) * 0.58, cx, cy };
  const eyes = [-24.5, 24.5].map(baseX => {
    const eye = { baseX, baseY: -17.5, kind, open, width, height, projection };
    const [x, y] = spherePoint(eye, 0, 0);
    const left = spherePoint(eye, -width / 2, 0);
    const right = spherePoint(eye, width / 2, 0);
    return { ...eye, x, y, projectedWidth: Math.hypot(right[0] - left[0], right[1] - left[1]) };
  });

  return { body: transform(BODY_CONTOUR, cx, cy, scaleX, scaleY, angle), eyes };
}
