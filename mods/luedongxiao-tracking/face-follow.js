const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const rad = Math.PI / 180;
const deadband = value => Math.abs(value) < 0.13 ? 0 : value;

// Camera coordinates are unmirrored. Physical yaw is positive toward the robot's left.
// This is position following, not identity recognition.
export function createFaceFollower({ yawSign = -1, pitchSign = -1 } = {}) {
  let lastSeen = -Infinity, lastTick, selected, x = 0, y = 0, yaw = 0, pitch = -20;
  let paused = false, locked = false;
  return {
    observe(faces, width, height, now) {
      if (!(width > 0 && height > 0) || paused) return false;
      const valid = faces.filter(box =>
        [box.left, box.right, box.top, box.bottom, box.score].every(Number.isFinite) &&
        box.score >= 0.65 && box.left >= 0 && box.top >= 0 &&
        box.right <= width && box.bottom <= height &&
        box.right - box.left >= 20 && box.bottom - box.top >= 20,
      ).map(box => ({ ...box,
        x: (box.left + box.right) / width - 1,
        y: (box.top + box.bottom) / height - 1,
        area: (box.right - box.left) * (box.bottom - box.top),
      }));
      let next;
      if (selected && now - lastSeen < 700) {
        next = valid.reduce((best, box) => {
          const distance = Math.hypot(box.x - selected.x, box.y - selected.y);
          if (distance > 0.7) return best;
          return !best || distance < best.distance ? { ...box, distance } : best;
        }, undefined);
      } else next = valid.sort((a, b) => b.area - a.area)[0];
      if (!next) return false;
      selected = next; lastSeen = now; locked = true;
      return true;
    },
    pause(value = true) {
      if (paused === value) return;
      paused = value; selected = undefined; lastSeen = -Infinity;
    },
    get paused() { return paused; },
    sample(now) {
      const dt = lastTick === undefined ? 0 : clamp((now - lastTick) / 1000, 0, 0.3);
      lastTick = now;
      const active = !paused && now - lastSeen < 1400;
      const alpha = 1 - Math.exp(-dt / 0.09);
      const targetX = active ? selected.x : 0, targetY = active ? selected.y : 0;
      x += (targetX - x) * alpha; y += (targetY - y) * alpha;
      if (active) {
        yaw = clamp(yaw + clamp(yawSign * deadband(x) * 32, -22, 22) * dt, -20, 20);
        pitch = clamp(pitch + clamp(pitchSign * deadband(y) * 20, -14, 14) * dt, -30, -10);
      } else if (locked) {
        const returnStep = 8 * dt;
        yaw += clamp(-yaw, -returnStep, returnStep);
        pitch += clamp(-20 - pitch, -returnStep, returnStep);
      }
      return { active, everSeen: locked, x, y, yaw: yaw * rad, pitch: pitch * rad,
        box: active ? selected : undefined };
    },
  };
}
