// M0 兼容门槛 1–5（提案 §5）：untouched 装载往返、切换检查点与逐语法存活实测。
// 运行（仓库根目录）：
//   node scripts/m0/harness/roundtrip-check.mjs            默认配置（整篇规范化序列化）
//   node scripts/m0/harness/roundtrip-check.mjs preserve   Crepe preserveSource 配置（源文本保留）
// 两种配置各产出一份报告，任务 8 对比后给出 M1 的配置判定。
import { readFile, readdir } from 'node:fs/promises';
import matter from 'gray-matter';
import { withHarness, writeReport } from './driver.mjs';

const preserveMode = process.argv[2] === 'preserve';

const fixtures = [
  '',
  '\r\n# CRLF\r\n\r\ntext  \r\n',
  '\n\n',
  '[link][id]\n\n[id]: https://example.com\n',
  '<script>alert(1)</script>\n\n| a | b |\n| - | - |\n| 1 | 2 |',
  "```python\nx = '$$'\n\nprint(x)\n```\n\n$$\na^2\n$$\n",
  '~~~js\n```\n~~~\n',
  '## 中文\n\n> 一段引文\n>\n> 下一段\n\n- [x] task\n  - child\n',
  // 提案 §5.2 点名的 Mermaid 与脚注：语料库 28 篇文章中两者均为 0 覆盖，
  // 用 fixture 补齐门槛 2 的语法类别（M0 执行期对计划 fixture 集的补充）。
  '## 图解\n\n```mermaid\nflowchart LR\n  A-->B\n```\n',
  '段落文字带脚注[^1]。\n\n[^1]: 脚注内容。\n',
];

// 关键语法类别的存活标记（门槛 4：未知/危险语法的处置被记录而非静默丢弃）。
const syntaxTokens = {
  'fixture-1': ['# CRLF'],
  'fixture-3': ['[link][id]', '[id]: https://example.com'],
  'fixture-4': ['| a | b |', '| 1 | 2 |'],
  'fixture-5': ['$$', 'a^2', "x = '$$'", 'print(x)'],
  'fixture-6': ['~~~'],
  'fixture-7': ['## 中文', '> 一段引文', '- [x] task'],
  'fixture-8': ['```mermaid', 'flowchart LR', 'A-->B'],
  'fixture-9': ['[^1]:', '脚注内容'],
};

const postsDir = new URL('../../../src/content/posts/', import.meta.url);
const sources = [];
for (const name of (await readdir(postsDir)).filter((file) => file.endsWith('.md'))) {
  const raw = await readFile(new URL(name, postsDir), 'utf8');
  sources.push({ id: `posts/${name}`, body: matter(raw).content });
}
fixtures.forEach((body, index) => sources.push({ id: `fixture-${index}`, body }));

const firstDifference = (left, right) => {
  const limit = Math.min(left.length, right.length);
  for (let index = 0; index < limit; index += 1) if (left[index] !== right[index]) return index;
  return left.length === right.length ? -1 : limit;
};

await withHarness(async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await page.goto(preserveMode ? 'http://127.0.0.1:5199/?preserve=1' : 'http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  const setAndWait = async (markdown) => {
    await page.evaluate((md) => window.__m0.setMarkdown(md), markdown);
    await page.waitForFunction(() => window.__m0.ready === true);
  };

  const rows = [];
  for (const [index, source] of sources.entries()) {
    await setAndWait(source.body);
    const untouched = await page.evaluate(() => window.__m0.getMarkdown());
    // 门槛 5 抽样：每第三个来源额外验证 可视化→源码→可视化 切换保内容。
    let switchPreserved = null;
    if (index % 3 === 0) {
      await page.locator('[data-testid="mode-source"]').click();
      await page.waitForFunction(() => window.__m0.mode === 'source' && window.__m0.ready === true);
      await page.locator('[data-testid="mode-visual"]').click();
      await page.waitForFunction(() => window.__m0.mode === 'visual' && window.__m0.ready === true);
      const afterSwitch = await page.evaluate(() => window.__m0.getMarkdown());
      switchPreserved = afterSwitch === untouched;
    }
    const tokens = syntaxTokens[source.id] ?? [];
    rows.push({
      id: source.id,
      untouchedIdentical: untouched === source.body,
      untouchedFirstDifference: firstDifference(source.body, untouched),
      untouchedLengthDelta: untouched.length - source.body.length,
      switchPreserved,
      syntaxSurvival: Object.fromEntries(
        tokens.map((token) => [token, untouched.includes(token)]),
      ),
    });
  }

  // 门槛 3 计量：对第一篇文章做单字符编辑，记录规范化范围。
  const article = sources.find((source) => source.id.startsWith('posts/'));
  await setAndWait(article.body);
  await page.locator('.visual-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('测');
  const edited = await page.evaluate(() => window.__m0.getMarkdown());

  await writeReport(preserveMode ? 'roundtrip-report-preserve.json' : 'roundtrip-report.json', {
    preserveSource: preserveMode,
    sourceCount: sources.length,
    untouchedIdenticalCount: rows.filter((row) => row.untouchedIdentical).length,
    switchCheckedCount: rows.filter((row) => row.switchPreserved !== null).length,
    switchPreservedCount: rows.filter((row) => row.switchPreserved === true).length,
    editSample: {
      id: article.id,
      editedContainsMarker: edited.includes('测'),
      editedLengthDelta: edited.length - article.body.length,
      editedFirstDifference: firstDifference(article.body, edited),
    },
    pageErrors,
    rows,
  });
  if (pageErrors.length) throw new Error(`page errors: ${pageErrors.join('; ')}`);
});