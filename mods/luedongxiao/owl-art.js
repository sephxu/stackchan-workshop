// Coordinates and expression poses from the approved Bot interaction artwork.
export const screen = { width: 320, height: 240, left: 50, top: 10, side: 220 };
export const palettes = {
  day: { background: '#ffffff', window: '#000000', ink: '#ffffff' },
  night: { background: '#121212', window: '#ffffff', ink: '#121212' },
};

const unit = value => (value - 58) / 3.96;
const point = ([x, y]) => [unit(x), unit(y)];
const eyes = [
  {
    contour: [[124, 280], [117, 254], [131, 214], [160, 200], [201, 178], [245, 199], [245, 245]],
    center: [191, 232], travel: 10.4,
  },
  {
    contour: [[299, 233], [285, 209], [294, 175], [317, 156], [351, 131], [398, 146], [403, 196]],
    center: [344, 188], travel: 9.4,
  },
].map(({ contour, center, travel }) => ({ contour: contour.map(point), center: point(center), travel }));

const poses = {
  idle: { x: .76, y: -.45, lids: [1, 1], bows: [-1, -1], gape: 0, tilt: 0, tracking: 1 },
  happy: { x: .16, y: -.1, lids: [0, 0], bows: [-4.5, -4.1], gape: .65, tilt: -1.1, tracking: .24 },
  disturbed: { x: -.69, y: -.15, lids: [.22, .46], bows: [.8, -.2], gape: 0, tilt: 1.5, tracking: .24 },
  sleepy: { x: 0, y: .28, lids: [0, 0], bows: [2.8, 2.5], gape: 0, tilt: 1.8, tracking: 0 },
};
const fractions = [0, 1 / 6, 1 / 3, .5, 2 / 3, 5 / 6, 1];
const curvature = [0, 2 / 3, 1, 1, 1, 2 / 3, 0];
const circle = Array.from({ length: 24 }, (_, i) => {
  const angle = i * Math.PI / 12;
  return [Math.cos(angle), Math.sin(angle)];
});
const mix = (a, b, amount) => a + (b - a) * amount;

function eyelid({ contour, center, travel }, index, pose, x, y, wink, fastPupils) {
  const aperture = pose.lids[index] * (index === 0 ? 1 - wink : 1);
  const bow = index === 0 ? mix(pose.bows[index], -3.8, wink) : pose.bows[index];
  const [start, , , , , , end] = contour;
  const ring = contour.map(([px, py], i) => [
    mix(mix(start[0], end[0], fractions[i]), px, aperture),
    mix(mix(start[1], end[1], fractions[i]) + (bow - 1) * curvature[i], py, aperture),
  ]);
  const lower = [mix(start[0], end[0], .5), mix(start[1], end[1], .5) +
    (bow + .7) * 2 * Math.max(0, 1 - aperture)];
  const aim = [center[0] + x * travel, center[1] + y * 6.7 - x * 2.4];
  const pupil = aperture > .16
    ? (fastPupils
      ? circle.map(([dx, dy]) => [aim[0] + dx * 5.05, aim[1] + dy * 5.05])
      : clipPupil(ring, lower, aim))
    : [];
  return { ring, lower, pupil };
}

// Intersect the sampled eye with the convex pupil. This keeps moving pupils
// inside the original eye contour even when the lids narrow or look sideways.
function clipPupil(ring, lower, [cx, cy]) {
  function sample(points) {
    const steps = 8;
    return Array.from({ length: steps }, (_, i) => {
      let segment = points;
      while (segment.length > 1) {
        segment = segment.slice(1).map(([x, y], j) =>
          [mix(segment[j][0], x, i / steps), mix(segment[j][1], y, i / steps)]);
      }
      return segment[0];
    });
  }
  let polygon = [
    ...sample(ring.slice(0, 4)),
    ...sample(ring.slice(3)),
    ...sample([ring[6], lower, ring[0]]),
  ];
  for (let i = 0; i < circle.length && polygon.length; i++) {
    const [ax, ay] = circle[i];
    const [bx, by] = circle[(i + 1) % circle.length];
    const distance = ([x, y]) => (bx - ax) * (y - cy - ay * 5.05) - (by - ay) * (x - cx - ax * 5.05);
    const clipped = [];
    let previous = polygon[polygon.length - 1];
    let previousDistance = distance(previous);
    for (const current of polygon) {
      const currentDistance = distance(current);
      if ((currentDistance >= 0) !== (previousDistance >= 0)) {
        const t = previousDistance / (previousDistance - currentDistance);
        clipped.push([mix(previous[0], current[0], t), mix(previous[1], current[1], t)]);
      }
      if (currentDistance >= 0) clipped.push(current);
      previous = current;
      previousDistance = currentDistance;
    }
    polygon = clipped;
  }
  return polygon;
}

export function frameFor(state, gaze, head, wink, fastPupils = false) {
  const pose = poses[state];
  const eyeX = mix(pose.x, gaze.x, gaze.weight * pose.tracking);
  const eyeY = mix(pose.y, gaze.y, gaze.weight * pose.tracking);
  const headX = mix(pose.x, head.x, head.weight * pose.tracking);
  const headY = mix(pose.y, head.y, head.weight * pose.tracking);
  const angle = (headX * 2.2 + pose.tilt) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const transform = ([x, y]) => [
    screen.left + (51 + (x - 51) * cos - (y - 48) * sin + headX * 2.15) * 2.2,
    screen.top + (48 + (x - 51) * sin + (y - 48) * cos + headY * 1.6 + (state === 'sleepy' ? 1.1 : 0)) * 2.2,
  ];
  return { eyes: eyes.map((eye, i) => eyelid(eye, i, pose, eyeX, eyeY, wink, fastPupils)), transform, gape: pose.gape };
}
