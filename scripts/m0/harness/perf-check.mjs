// M0 性能基线（提案 §9）：三万字文章首次可编辑不超过 2 秒；
// 连续输入无明显卡顿（操作化：采样帧间隔最大值 < 100ms）。
// 运行：node scripts/m0/harness/perf-check.mjs（仓库根目录）
import { withHarness, writeReport } from './driver.mjs';

const paragraph =
  '砚山工作台性能基线段落：快速输入混合中文与 English text with $$x^2$$ formulas and `inline code` under load. ';
let big = '';
let section = 0;
while (big.length < 30000 && section < 400) {
  section += 1;
  big += `## Section ${section}\n\n${paragraph}${paragraph}\n\n`;
}
const lastMarker = `## Section ${section}`;

await withHarness(async ({ page }) => {
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  // 首次可编辑时间：setMarkdown 到大文档完整序列化且引擎就绪。
  const firstEditableMs = await page.evaluate(
    async ({ markdown, marker }) => {
      const started = performance.now();
      window.__m0.setMarkdown(markdown);
      await new Promise((resolve) => {
        const tick = () => {
          if (window.__m0.ready && window.__m0.getMarkdown().includes(marker)) resolve(null);
          else requestAnimationFrame(tick);
        };
        tick();
      });
      return performance.now() - started;
    },
    { markdown: big, marker: lastMarker },
  );

  // 连续输入：输入 160 字符期间采样 rAF 帧间隔。
  await page.evaluate(() => {
    window.__frames = [];
    window.__sampling = true;
    const sample = (time) => {
      window.__frames.push(time);
      if (window.__sampling) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.locator('.visual-editor').click();
  const typedAt = Date.now();
  await page.keyboard.type('性能基线输入测试'.repeat(20), { delay: 5 });
  const typeDurationMs = Date.now() - typedAt;
  const gaps = await page.evaluate(() => {
    window.__sampling = false;
    const deltas = [];
    for (let index = 1; index < window.__frames.length; index += 1) {
      deltas.push(window.__frames[index] - window.__frames[index - 1]);
    }
    deltas.sort((left, right) => left - right);
    const pick = (quantile) =>
      deltas.length ? deltas[Math.min(deltas.length - 1, Math.floor(quantile * deltas.length))] : null;
    return {
      count: deltas.length,
      p50: pick(0.5),
      p95: pick(0.95),
      max: deltas.length ? deltas[deltas.length - 1] : null,
    };
  });

  await writeReport('perf-baseline.json', {
    chars: big.length,
    firstEditableMs: Math.round(firstEditableMs),
    firstEditableTargetMs: 2000,
    typedChars: 160,
    typeDurationMs,
    frameGaps: gaps,
    maxFrameGapTargetMs: 100,
  });
});