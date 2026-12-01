import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PANELS, analyzeFrame, checkEyes, duplicateFrameFailure, inspectModArchive, staticChecks,
} from '../mods/grok/preview.mjs';

const orange = [230, 120, 20];
const green = [20, 190, 70];
const black = [0, 0, 0];
const white = [255, 255, 255];

function canvas(width, height, paint) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 255;
  }
  const fill = (x0, y0, x1, y1, rgb) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
      }
    }
  };
  paint(fill);
  return data;
}

function frame(id, label, data, width, height) {
  return { id, label, data, width, height };
}

test('panel order is the six states agents are asked to inspect', () => {
  assert.deepEqual(PANELS.map((item) => item[0]), ['idle', 'happy', 'disturbed', 'sleepy', 'gaze-left', 'gaze-right']);
  assert.deepEqual(PANELS.map((item) => item[1]), ['待机', '开心', '被打扰', '犯困', '向左看', '向右看']);
});

test('shipped Grok archive stays inside the activity budget and XS 17.9.2', () => {
  const bytes = readFileSync(new URL('../public/downloads/grok/grok.xsa', import.meta.url));
  const info = inspectModArchive('grok.xsa', bytes);
  assert.deepEqual(staticChecks(info), []);
  assert.equal(info.version.join('.'), '17.9.2');
});

test('duplicate frames fail and distinct frames do not', () => {
  assert.equal(duplicateFrameFailure(['aa', 'bb', 'cc', 'dd', 'ee', 'ff']), null);
  assert.match(duplicateFrameFailure(['aa', 'bb', 'aa', 'dd', 'ee', 'ff']), /六帧/);
});

test('eyes inside a face, including background-colored eyes, stay inside', () => {
  const width = 160;
  const height = 120;
  const data = canvas(width, height, (fill) => {
    fill(30, 20, 130, 100, black);
    fill(48, 40, 64, 58, white);
    fill(96, 40, 112, 58, white);
  });
  const idle = frame('idle', '待机', data, width, height);
  const left = frame('gaze-left', '向左看', canvas(width, height, (fill) => {
    fill(30, 20, 130, 100, black);
    fill(40, 40, 56, 58, white);
    fill(84, 40, 100, 58, white);
  }), width, height);
  const right = frame('gaze-right', '向右看', canvas(width, height, (fill) => {
    fill(30, 20, 130, 100, black);
    fill(60, 40, 76, 58, white);
    fill(104, 40, 120, 58, white);
  }), width, height);
  const result = checkEyes([idle, left, right]);
  assert.deepEqual(result.failures, [], result.failures.join('\n'));
  assert.equal(idle.analysis.eyes.length, 2);
  assert.ok(idle.analysis.centroidX > left.analysis.centroidX + 6);
  assert.ok(right.analysis.centroidX > idle.analysis.centroidX + 6);
});

test('eyes in a thin ear or outside the silhouette fail the gaze check', () => {
  const width = 160;
  const height = 140;
  const ear = canvas(width, height, (fill) => {
    fill(40, 50, 120, 120, orange);
    fill(78, 8, 83, 50, orange);
    fill(78, 12, 83, 28, green);
  });
  const outside = canvas(width, height, (fill) => {
    fill(40, 50, 120, 120, orange);
    fill(4, 4, 22, 20, green);
  });
  const earResult = checkEyes([frame('gaze-left', '向左看', ear, width, height)]);
  assert.ok(earResult.failures.some((line) => line.includes('薄') || line.includes('轮廓')), earResult.failures.join('\n'));
  const outsideResult = checkEyes([frame('gaze-right', '向右看', outside, width, height)]);
  assert.ok(outsideResult.failures.some((line) => line.includes('剪影外')), outsideResult.failures.join('\n'));
});

test('a blank idle frame and a host bar are rejected', () => {
  const blank = canvas(80, 60, () => {});
  const blankResult = checkEyes([frame('idle', '待机', blank, 80, 60)]);
  assert.ok(blankResult.failures.some((line) => line.includes('空白')));
  const barred = canvas(160, 120, (fill) => {
    fill(0, 0, 160, 28, black);
    fill(40, 40, 120, 100, orange);
    fill(58, 55, 70, 67, green);
    fill(90, 55, 102, 67, green);
  });
  const barredResult = checkEyes([frame('idle', '待机', barred, 160, 120)]);
  assert.ok(barredResult.failures.some((line) => line.includes('顶栏')), barredResult.failures.join('\n'));
  assert.equal(analyzeFrame(barred, 160, 120).hostBar, true);
});

test('gaze that does not move the eyes fails the direction check', () => {
  const width = 160;
  const height = 120;
  const paint = (fill, shift) => {
    fill(30, 25, 130, 105, orange);
    fill(52 + shift, 48, 66 + shift, 62, green);
    fill(94 + shift, 48, 108 + shift, 62, green);
  };
  const idle = frame('idle', '待机', canvas(width, height, (fill) => paint(fill, 0)), width, height);
  const left = frame('gaze-left', '向左看', canvas(width, height, (fill) => paint(fill, 12)), width, height);
  const result = checkEyes([idle, left]);
  assert.ok(result.failures.some((line) => line.includes('左侧')), result.failures.join('\n'));
});
