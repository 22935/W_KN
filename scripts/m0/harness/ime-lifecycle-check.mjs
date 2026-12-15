// M0 输入法与 React 19 生命周期验证（提案 §3.1/§5）：组合期间不得强制序列化；
// StrictMode 双挂载、快速切换与重载不得丢内容或抛错。
// 运行：node scripts/m0/harness/ime-lifecycle-check.mjs（仓库根目录）
import { withHarness, writeReport } from './driver.mjs';

await withHarness(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  // Playwright 的 CDPSession 入口在 BrowserContext 上（chromium-only）。
  const cdp = await page.context().newCDPSession(page);

  // 种子非空内容：「组合期间文档保持不变」只在已有内容时才有意义。
  await page.evaluate(() => window.__m0.setMarkdown('种子段落'));
  await page.waitForFunction(() => window.__m0.getMarkdown().includes('种子段落'));

  // 在编辑器上记录组合事件：判定 CDP 是否真实投递了组合事件。
  await page.evaluate(() => {
    window.__compositionEvents = [];
    const editor = document.querySelector('.visual-editor [contenteditable="true"]');
    for (const type of ['compositionstart', 'compositionupdate', 'compositionend']) {
      editor.addEventListener(type, (event) => {
        window.__compositionEvents.push(`${type}:${event.data ?? ''}`);
      });
    }
  });

  // 直接聚焦可编辑区（外层容器点击可能落空）。
  await page.locator('.visual-editor [contenteditable="true"]').click();
  const focused = await page.evaluate(
    () => document.activeElement?.getAttribute('contenteditable') === 'true',
  );

  const before = await page.evaluate(() => window.__m0.getMarkdown());
  await cdp.send('Input.imeSetComposition', { text: 'nihao', selectionStart: 5, selectionEnd: 5 });
  await page.waitForTimeout(300);
  const during = await page.evaluate(() => window.__m0.getMarkdown());
  const eventsDuring = await page.evaluate(() => window.__compositionEvents.slice());

  // 提交组合为中文文本。
  await cdp.send('Input.insertText', { text: '你好' });
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__m0.getMarkdown());
  const eventsAfter = await page.evaluate(() => window.__compositionEvents.slice());

  // 应急旁证（计划任务 5 步骤 2）：CDP 未投递真实组合事件时，
  // 记录合成 CompositionEvent 路径作为旁证，主结论仍以真实事件为准。
  let synthetic = null;
  if (eventsDuring.length === 0) {
    synthetic = await page.evaluate(() => {
      const editor = document.querySelector('.visual-editor [contenteditable="true"]');
      const fired = [];
      editor.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
      fired.push('start');
      editor.dispatchEvent(new CompositionEvent('compositionupdate', { data: 'nihao' }));
      fired.push('update');
      const mid = window.__m0.getMarkdown();
      editor.dispatchEvent(new CompositionEvent('compositionend', { data: '你好' }));
      fired.push('end');
      return { fired, midMarkdown: mid };
    });
  }

  // 快速模式切换必须保内容（门槛 5 检查点行为）。
  const seed = '## 快速切换\n\n段落内容。\n';
  await page.evaluate((md) => window.__m0.setMarkdown(md), seed);
  for (let index = 0; index < 10; index += 1) {
    await page
      .locator(index % 2 ? '[data-testid="mode-visual"]' : '[data-testid="mode-source"]')
      .click();
  }
  await page.waitForFunction(() => window.__m0.ready === true);
  const afterSwitching = await page.evaluate(() => window.__m0.getMarkdown());

  // StrictMode 重载压力：三次全新挂载均就绪且无错误。
  for (let index = 0; index < 3; index += 1) {
    await page.reload();
    await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });
  }

  await writeReport('ime-lifecycle-report.json', {
    focused,
    composition: {
      heldDuringComposition: during === before,
      committedTextVisible: after.includes('你好'),
      before,
      during,
      after,
      eventsDuring,
      eventsAfter,
      syntheticContingency: synthetic,
    },
    rapidSwitchPreserved: afterSwitching.includes('快速切换') && afterSwitching.includes('段落内容'),
    reloadCount: 3,
    errors,
  });
  if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
});