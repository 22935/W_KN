// 任务 3 验收：window.__m0 契约端到端可用。
// 运行：node scripts/m0/harness/smoke.mjs（仓库根目录）
import { withHarness, writeReport } from './driver.mjs';

await withHarness(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  const seed = '# 标题\n\n正文段落 with $$x^2$$ and `code`.\n';
  await page.evaluate((md) => window.__m0.setMarkdown(md), seed);
  await page.waitForFunction(() => window.__m0.getMarkdown().includes('标题'));

  await page.locator('[data-testid="mode-source"]').click();
  await page.waitForFunction(() => window.__m0.mode === 'source' && window.__m0.ready === true);
  const fromSource = await page.evaluate(() => window.__m0.getMarkdown());

  await page.locator('[data-testid="mode-visual"]').click();
  await page.waitForFunction(() => window.__m0.mode === 'visual' && window.__m0.ready === true);
  const backInVisual = await page.evaluate(() => window.__m0.getMarkdown());

  await writeReport('smoke-report.json', {
    seed,
    fromSource,
    backInVisual,
    seedVisibleInSource: fromSource.includes('标题'),
    // 内容级断言：切换必须保住内容。公式定界符格式的规范化（实测：段中
    // $$x^2$$ 在默认序列化模式下变为行内 $x^2$）由任务 4 的双配置往返系统
    // 度量，不在 smoke 里按字节判定失败。
    switchPreserved:
      backInVisual.includes('标题') && backInVisual.includes('x^2') && backInVisual.includes('code'),
    pageErrors: errors,
  });
  if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
});