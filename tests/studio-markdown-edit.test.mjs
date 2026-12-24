import test from "node:test";
import assert from "node:assert/strict";
import {
  toggleInline,
  toggleLinePrefix,
  insertBlock,
  insertLink,
  insertImage,
  continueList,
  indentLines,
  cursorPosition,
  formatMarkdown,
  formatDocument,
  documentStats,
  outline,
} from "../apps/studio/src/lib/markdown-edit.mjs";

const sel = (start, end = start) => ({ start, end });

test("行内标记：包裹、取消与占位", () => {
  const wrapped = toggleInline("强调文字", sel(0, 4), "**");
  assert.equal(wrapped.text, "**强调文字**");
  assert.deepEqual(wrapped.selection, sel(2, 6));

  const unwrapped = toggleInline(wrapped.text, wrapped.selection, "**");
  assert.equal(unwrapped.text, "强调文字");

  const outside = toggleInline("**强调文字**", sel(2, 6), "**");
  assert.equal(outside.text, "强调文字");

  const empty = toggleInline("", sel(0), "`", "代码");
  assert.equal(empty.text, "`代码`");
  assert.deepEqual(empty.selection, sel(1, 3));
});

test("行级标记：标题层级、列表与整体取消", () => {
  const heading = toggleLinePrefix("标题", sel(0, 2), "heading", 2);
  assert.equal(heading.text, "## 标题");

  const switched = toggleLinePrefix(heading.text, sel(0, heading.text.length), "heading", 3);
  assert.equal(switched.text, "### 标题");

  const removed = toggleLinePrefix(switched.text, sel(0), "heading", 3);
  assert.equal(removed.text, "标题");

  const list = toggleLinePrefix("甲\n乙", sel(0, 3), "ul");
  assert.equal(list.text, "- 甲\n- 乙");

  const ordered = toggleLinePrefix(list.text, sel(0, list.text.length), "ol");
  assert.equal(ordered.text, "1. 甲\n2. 乙");

  const task = toggleLinePrefix("待办", sel(0), "task");
  assert.equal(task.text, "- [ ] 待办");

  const quote = toggleLinePrefix("引用", sel(0), "quote");
  assert.equal(quote.text, "> 引用");
});

test("行级标记保留已有缩进", () => {
  const result = toggleLinePrefix("  已有缩进", sel(4), "ul");
  assert.equal(result.text, "  - 已有缩进");
});

test("块级插入保证前后空行", () => {
  const fromText = insertBlock("前文", sel(2), "```\n\n```", 4);
  assert.equal(fromText.text, "前文\n\n```\n\n```\n");
  assert.equal(fromText.text.slice(fromText.selection.start, fromText.selection.end), "");

  const between = insertBlock("前文\n后文", sel(3, 3), "---");
  assert.equal(between.text, "前文\n\n---\n\n后文");
});

test("链接与图片插入把光标放在地址上", () => {
  const link = insertLink("看这里", sel(1, 3));
  assert.equal(link.text, "看[这里](https://)");
  assert.equal(link.text.slice(link.selection.start, link.selection.end), "https://");

  const image = insertImage("", sel(0), "示意图");
  assert.equal(image.text, "![示意图](/api/v1/assets/)");
  assert.equal(
    image.text.slice(image.selection.start, image.selection.end),
    "/api/v1/assets/",
  );
});

test("回车续写列表，空项回车退出列表", () => {
  const bullet = continueList("- 第一项", sel(5));
  assert.equal(bullet.handled, true);
  assert.equal(bullet.text, "- 第一项\n- ");

  const ordered = continueList("1. 第一项", sel(6));
  assert.equal(ordered.text, "1. 第一项\n2. ");

  const task = continueList("- [x] 已完成", sel(9));
  assert.equal(task.text, "- [x] 已完成\n- [ ] ");

  const exit = continueList("- ", sel(2));
  assert.equal(exit.handled, true);
  assert.equal(exit.text, "");

  const plain = continueList("普通段落", sel(5));
  assert.equal(plain.handled, false);

  const midLine = continueList("- 项目", sel(2));
  assert.equal(midLine.handled, false);
});

test("缩进与反缩进按整行处理", () => {
  const indented = indentLines("甲\n乙", sel(0, 3), 1);
  assert.equal(indented.text, "  甲\n  乙");
  const back = indentLines(indented.text, indented.selection, -1);
  assert.equal(back.text, "甲\n乙");
});

test("光标位置换算", () => {
  assert.deepEqual(cursorPosition("第一行\n第二行", 0), { line: 1, column: 1 });
  assert.deepEqual(cursorPosition("第一行\n第二行", 4), { line: 2, column: 1 });
  assert.deepEqual(cursorPosition("第一行\n第二行", 6), { line: 2, column: 3 });
});

test("整理格式：标题空格、空行、硬换行与结尾换行", () => {
  const messy = "#标题\n正文\n\n\n\n## 小节\n行尾空格   \n硬换行  \n";
  const formatted = formatMarkdown(messy);
  assert.equal(
    formatted,
    "# 标题\n\n正文\n\n## 小节\n\n行尾空格\n硬换行  \n",
  );
  assert.equal(formatMarkdown(""), "");
});

test("整理格式不改写围栏代码块内容", () => {
  const source = "正文\n```python\n#注释\nx = 1   \n```\n";
  const formatted = formatMarkdown(source);
  assert.equal(formatted, "正文\n\n```python\n#注释\nx = 1   \n```\n");
});

test("整理格式把选区夹回新长度", () => {
  const result = formatDocument("标题\n\n\n\n正文", sel(10, 12));
  assert.equal(result.text, "标题\n\n正文\n");
  assert.ok(result.selection.end <= result.text.length);
});

test("文档统计按中文字与英文词计数", () => {
  const stats = documentStats("中文四个字 with two words\n\n第二段");
  assert.equal(stats.words, 5 + 3 + 3);
  assert.equal(stats.paragraphs, 2);
  assert.equal(stats.lines, 3);
  assert.equal(documentStats("").words, 0);
});

test("大纲忽略代码块内的井号", () => {
  const items = outline("# 一级\n\n```\n# 代码里的井号\n```\n\n## 二级 ##\n");
  assert.deepEqual(items, [
    { level: 1, text: "一级", line: 1 },
    { level: 2, text: "二级", line: 7 },
  ]);
});
