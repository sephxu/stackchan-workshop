import { Container, Port, Skin, Texture } from 'piu/MC';
import Bitmap from 'commodetto/Bitmap';
import Time from 'time';

// Ephemeral display on the robot only. No capture file, network, or image trace.
export function createTrackingPreview({ onToggle }) {
  let shown = false, pixels, texture, pixelFormat, boxes = [];
  let draws = 0, copies = 0, copyMaxMs = 0, statsAt = Time.ticks;
  const port = new Port(null, { left: 0, top: 0, width: 320, height: 240,
    Behavior: class extends Behavior {
      onDraw(port) {
        draws++;
        const elapsed = (Time.ticks - statsAt) >>> 0;
        if (elapsed >= 1000) {
          trace('[owl-preview] ' + JSON.stringify({draws,copies,copyMaxMs,elapsedMs:elapsed}) + '\n');
          draws = 0; copies = 0; copyMaxMs = 0; statsAt = Time.ticks;
        }
        port.fillColor('black', 0, 0, 320, 240);
        if (texture) port.drawTexture(texture, 'white', 0, 0, 0, 0, 320, 240);
        for (const box of boxes) {
          const x = box.left, y = box.top, w = box.right - x, h = box.bottom - y;
          port.fillColor('#baff00', x, y, w, 2);
          port.fillColor('#baff00', x, y + h - 2, w, 2);
          port.fillColor('#baff00', x, y, 2, h);
          port.fillColor('#baff00', x + w - 2, y, 2, h);
        }
        port.fillColor('#ff7b34', 157, 117, 6, 6);
      }
    },
  });
  const view = new Container(null, { left: 0, top: 0, width: 320, height: 240,
    visible: false, active: true, skin: new Skin({fill:'black'}), contents: [port],
    Behavior: class extends Behavior { onTouchEnded() { setShown(false); } },
  });
  function setShown(value) {
    shown = value; view.visible = value; onToggle(value);
    draws = 0; copies = 0; copyMaxMs = 0; statsAt = Time.ticks;
    if (!value) { pixels = undefined; texture = undefined; boxes = []; }
  }
  return {
    view,
    get shown() { return shown; },
    toggle() { setShown(!shown); },
    update(frame, result, copyPixels) {
      if (!shown || frame.width !== 320 || frame.height !== 240) return;
      if (!pixels) {
        // Piu Texture keeps a native pixel pointer. Ordinary ArrayBuffer is
        // relocatable and Bitmap then stores an offset instead of that pointer.
        pixels = new Uint8Array(new SharedArrayBuffer(320 * 240 * 2));
        const bitmap = new Bitmap(320, 240, Bitmap.Default, pixels.buffer, 0);
        pixelFormat = bitmap.pixelFormat;
        texture = new Texture(undefined, undefined, bitmap);
      }
      const copyAt = Time.ticks;
      if (copyPixels) copyPixels(frame.buffer, pixels.buffer, pixelFormat === Bitmap.RGB565BE);
      else if (pixelFormat === Bitmap.RGB565BE) {
        const input = new Uint8Array(frame.buffer);
        for (let i = 0; i < pixels.length; i += 2) { pixels[i] = input[i+1]; pixels[i+1] = input[i]; }
      } else pixels.set(new Uint8Array(frame.buffer));
      copies++; copyMaxMs = Math.max(copyMaxMs, (Time.ticks - copyAt) >>> 0);
      boxes = result.faces; port.invalidate();
    },
  };
}
