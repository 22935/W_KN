// M0 输入法与 React 19 生命周期验证（提案 §3.1/§5）：组合期间不得强制序列化；
// StrictMode 双挂载、快速切换与重载不得丢内容或抛错。
// 运行：node scripts/m0/harness/ime-lifecycle-check.mjs（仓库根目录）
import { withHarness, writeReport } from './driver.mjs';

await withHarness(async ({ page, browser }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  const cdp = await browser.newCDPSession(page);
  await page.evaluate(() => window.__m0.setMarkdown(''));
  await page.locator('.visual-editor').click();

  // 拼音组合开始：文档必须保持不变（组合期间不强制序列化/重建）。
  const before = await page.evaluate(() => window.__m0.getMarkdown());
  await cdp.send('Input.imeSetComposition', { text: 'nihao', selectionStart: 5, selectionEnd: 5 });
  await page.waitForTimeout(300);
  const during = await page.evaluate(() => window.__m0.getMarkdown());
  // 提交组合为中文文本。
  await cdp.send('Input.insertText', { text: '你好' });
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__m0.getMarkdown());

  // 快速模式切换必须保内容（门槛 5 检查点行为）。
  const seed = '## 快速切换\n\n段落内容。\n';
  await page.evaluate((md) => window.__m0.setMarkdown(md), seed);
  for (let index = 0; index < 10; index += 1) {
    await page.locator(index % 2 ? '[data-testid="mode-visual"]' : '[data-testid="mode-source"]').click();
  }
  await page.waitForFunction(() => window.__m0.ready === true);
  const afterSwitching = await page.evaluate(() => window.__m0.getMarkdown());

  // StrictMode 重载压力：三次全新挂载均就绪且无错误。
  for (let index = 0; index < 3; index += 1) {
    await page.reload();
    await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });
  }

  await writeReport('ime-lifecycle-report.json', {
    composition: {
      heldDuringComposition: during === before,
      committedTextVisible: after.includes('你好'),
      before,
      during,
      after,
    },
    rapidSwitchPreserved: afterSwitching.includes('快速切换') && afterSwitching.includes('段落内容'),
    reloadCount: 3,
    errors,
  });
  if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
});