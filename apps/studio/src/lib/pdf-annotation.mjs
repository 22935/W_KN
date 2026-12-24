// 文献页内批注的坐标与几何工具：坐标统一以未旋转页面为基准归一化到 0..1，
// 渲染与交互时再按页面旋转角度换算，保证缩放、旋转后批注仍贴在原文位置。

export const ANNOTATION_COLORS = {
  yellow: "#e8a317",
  green: "#2f9e6b",
  red: "#d64545",
  blue: "#3b82f6",
};

export function normalizeRotation(rotation) {
  const value = ((Number(rotation) % 360) + 360) % 360;
  return [0, 90, 180, 270].includes(value) ? value : 0;
}

// 未旋转归一化坐标 -> 旋转后视图中的归一化坐标（顺时针旋转）。
export function rotatePoint(point, rotation) {
  const [u, v] = point;
  switch (normalizeRotation(rotation)) {
    case 90:
      return [1 - v, u];
    case 180:
      return [1 - u, 1 - v];
    case 270:
      return [v, 1 - u];
    default:
      return [u, v];
  }
}

// 旋转后视图中的归一化坐标 -> 未旋转归一化坐标。
export function unrotatePoint(point, rotation) {
  const [a, b] = point;
  switch (normalizeRotation(rotation)) {
    case 90:
      return [b, 1 - a];
    case 180:
      return [1 - a, 1 - b];
    case 270:
      return [1 - b, a];
    default:
      return [a, b];
  }
}

export function clampPoint(point, min = 0, max = 1) {
  return [
    Math.min(max, Math.max(min, Number(point[0]) || 0)),
    Math.min(max, Math.max(min, Number(point[1]) || 0)),
  ];
}

export function roundPoint(point, digits = 4) {
  const scale = 10 ** digits;
  return [Math.round(point[0] * scale) / scale, Math.round(point[1] * scale) / scale];
}

// 旋转后页面的逻辑尺寸，可直接作为 SVG viewBox 尺寸。
export function rotatedPageSize(width, height, rotation) {
  const value = normalizeRotation(rotation);
  return value === 90 || value === 270
    ? { width: height, height: width }
    : { width, height };
}

// 把未旋转归一化坐标换算为 SVG 用户坐标（viewBox 与旋转后逻辑尺寸一致）。
export function toSvgPoints(points, rotation, pageWidth, pageHeight) {
  const box = rotatedPageSize(pageWidth, pageHeight, rotation);
  return points.map((point) => {
    const [a, b] = rotatePoint(point, rotation);
    return [a * box.width, b * box.height];
  });
}

export function pathFromPoints(points) {
  if (!points.length) return "";
  const round = (value) => Math.round(value * 100) / 100;
  return points
    .map(
      ([x, y], index) =>
        (index ? "L" : "M") + round(x) + " " + round(y),
    )
    .join(" ");
}

export function polylineLength(points) {
  let total = 0;
  for (let index = 1; index < points.length; index++)
    total += Math.hypot(
      points[index][0] - points[index - 1][0],
      points[index][1] - points[index - 1][1],
    );
  return total;
}

// 箭头：端点回退半个箭头，避免线帽越过箭头尖端；返回三角形顶点（SVG 坐标）。
export function arrowHeadPoints(from, to, headSize) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  if (!length) return [];
  const angle = Math.atan2(dy, dx);
  const spread = Math.PI / 7;
  return [
    to,
    [
      to[0] - headSize * Math.cos(angle - spread),
      to[1] - headSize * Math.sin(angle - spread),
    ],
    [
      to[0] - headSize * Math.cos(angle + spread),
      to[1] - headSize * Math.sin(angle + spread),
    ],
  ];
}

export function arrowLineEnd(from, to, headSize) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  if (!length) return to;
  const shrink = Math.max(0, length - headSize * 0.75);
  return [from[0] + (dx / length) * shrink, from[1] + (dy / length) * shrink];
}

// 笔迹抽稀：既要保证平滑，也要限制在契约允许的 400 个点以内。
export function appendStrokePoint(points, point, minDistance = 0.0035, limit = 400) {
  if (points.length >= limit) return points;
  const last = points[points.length - 1];
  if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < minDistance)
    return points;
  return [...points, point];
}

export function isValidDraft(kind, points) {
  if (kind === "text") return points.length === 1;
  if (!points || points.length < 2) return false;
  if (kind === "rect" || kind === "arrow") {
    const [from, to] = [points[0], points[points.length - 1]];
    return (
      Math.abs(to[0] - from[0]) > 0.012 || Math.abs(to[1] - from[1]) > 0.012
    );
  }
  return polylineLength(points) > 0.012;
}

export const ANNOTATION_KIND_LABELS = {
  pen: "画笔",
  highlight: "高亮",
  rect: "框选",
  arrow: "箭头",
  text: "文字批注",
};

export const ANNOTATION_COLOR_LABELS = {
  yellow: "黄色",
  green: "绿色",
  red: "红色",
  blue: "蓝色",
};

export function annotationSummary(annotation) {
  const text = (annotation.text || "").trim();
  if (text) return text.length > 36 ? text.slice(0, 36) + "…" : text;
  return (ANNOTATION_KIND_LABELS[annotation.kind] || annotation.kind) + "标记";
}
