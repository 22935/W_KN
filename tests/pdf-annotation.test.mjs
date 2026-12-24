import test from "node:test";
import assert from "node:assert/strict";
import {
  appendStrokePoint,
  arrowHeadPoints,
  arrowLineEnd,
  isValidDraft,
  pathFromPoints,
  rotatePoint,
  rotatedPageSize,
  toSvgPoints,
  unrotatePoint,
} from "../apps/studio/src/lib/pdf-annotation.mjs";

test("旋转与逆变换在四个角度上往返一致", () => {
  const points = [
    [0.1, 0.2],
    [0.8, 0.35],
    [0.5, 0.5],
    [0, 1],
    [1, 0],
  ];
  for (const rotation of [0, 90, 180, 270, -90, 450]) {
    for (const point of points) {
      const back = unrotatePoint(rotatePoint(point, rotation), rotation);
      assert.ok(Math.abs(back[0] - point[0]) < 1e-9);
      assert.ok(Math.abs(back[1] - point[1]) < 1e-9);
    }
  }
});

test("旋转 90 度时交换逻辑尺寸，并把页面左上角映射到右上角", () => {
  assert.deepEqual(rotatedPageSize(600, 800, 90), { width: 800, height: 600 });
  assert.deepEqual(rotatedPageSize(600, 800, 270), { width: 800, height: 600 });
  assert.deepEqual(rotatedPageSize(600, 800, 180), { width: 600, height: 800 });
  assert.deepEqual(toSvgPoints([[0, 0]], 90, 600, 800), [[800, 0]]);
  assert.deepEqual(toSvgPoints([[1, 1]], 90, 600, 800), [[0, 600]]);
  assert.deepEqual(toSvgPoints([[0.25, 0.5]], 180, 600, 800), [[450, 400]]);
  assert.deepEqual(toSvgPoints([[0.25, 0.5]], 0, 600, 800), [[150, 400]]);
});

test("路径、箭头与草稿校验覆盖绘制几何", () => {
  assert.equal(pathFromPoints([]), "");
  assert.equal(pathFromPoints([[10, 15], [20.456, 30]]), "M10 15 L20.46 30");
  const head = arrowHeadPoints([0, 0], [100, 0], 10);
  assert.deepEqual(head[0], [100, 0]);
  assert.ok(Math.abs(Math.hypot(head[1][0] - 100, head[1][1]) - 10) < 1e-6);
  assert.ok(Math.abs(arrowLineEnd([0, 0], [100, 0], 10)[0] - 92.5) < 1e-6);
  assert.deepEqual(arrowHeadPoints([0, 0], [0, 0], 10), []);
  assert.equal(isValidDraft("pen", [[0.1, 0.1], [0.2, 0.2]]), true);
  assert.equal(isValidDraft("pen", [[0.1, 0.1]]), false);
  assert.equal(isValidDraft("highlight", [[0.1, 0.1], [0.105, 0.105]]), false);
  assert.equal(isValidDraft("rect", [[0.2, 0.2], [0.21, 0.2]]), false);
  assert.equal(isValidDraft("rect", [[0.2, 0.2], [0.6, 0.5]]), true);
  assert.equal(isValidDraft("arrow", [[0.2, 0.2], [0.6, 0.5]]), true);
  assert.equal(isValidDraft("text", [[0.5, 0.5]]), true);
  assert.equal(isValidDraft("text", [[0.5, 0.5], [0.6, 0.6]]), false);
});

test("笔迹抽稀保持最小间距并限制在 400 点以内", () => {
  let points = [[0.5, 0.5]];
  points = appendStrokePoint(points, [0.5005, 0.5]);
  assert.equal(points.length, 1);
  points = appendStrokePoint(points, [0.51, 0.5]);
  assert.equal(points.length, 2);
  points = appendStrokePoint(points, [0.52, 0.5], 0.0035, 2);
  assert.equal(points.length, 2);
});
