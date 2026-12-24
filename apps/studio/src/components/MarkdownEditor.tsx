import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Sigma,
  Strikethrough,
  Table,
  Wand2,
  FileCode2,
  ListTree,
} from "lucide-react";
import {
  continueList,
  cursorPosition,
  documentStats,
  formatDocument,
  indentLines,
  insertBlock,
  insertImage,
  insertLink,
  outline,
  toggleInline,
  toggleLinePrefix,
  type EditResult,
  type EditSelection,
} from "../lib/markdown-edit.mjs";

type Tool = {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Bold;
  run: (text: string, selection: EditSelection) => EditResult;
};

type ToolGroup = { id: string; label: string; tools: Tool[] };

const TOOL_GROUPS: ToolGroup[] = [
  {
    id: "heading",
    label: "标题",
    tools: [
      {
        id: "h1",
        label: "一级标题",
        icon: Heading1,
        run: (text, selection) => toggleLinePrefix(text, selection, "heading", 1),
      },
      {
        id: "h2",
        label: "二级标题",
        icon: Heading2,
        run: (text, selection) => toggleLinePrefix(text, selection, "heading", 2),
      },
      {
        id: "h3",
        label: "三级标题",
        icon: Heading3,
        run: (text, selection) => toggleLinePrefix(text, selection, "heading", 3),
      },
    ],
  },
  {
    id: "emphasis",
    label: "强调",
    tools: [
      {
        id: "bold",
        label: "加粗",
        hint: "Ctrl B",
        icon: Bold,
        run: (text, selection) => toggleInline(text, selection, "**", "加粗"),
      },
      {
        id: "italic",
        label: "斜体",
        hint: "Ctrl I",
        icon: Italic,
        run: (text, selection) => toggleInline(text, selection, "*", "斜体"),
      },
      {
        id: "strike",
        label: "删除线",
        hint: "Ctrl Shift X",
        icon: Strikethrough,
        run: (text, selection) => toggleInline(text, selection, "~~", "删除线"),
      },
      {
        id: "code",
        label: "行内代码",
        hint: "Ctrl E",
        icon: Code,
        run: (text, selection) => toggleInline(text, selection, "`", "代码"),
      },
    ],
  },
  {
    id: "list",
    label: "列表",
    tools: [
      {
        id: "ul",
        label: "无序列表",
        icon: List,
        run: (text, selection) => toggleLinePrefix(text, selection, "ul"),
      },
      {
        id: "ol",
        label: "有序列表",
        icon: ListOrdered,
        run: (text, selection) => toggleLinePrefix(text, selection, "ol"),
      },
      {
        id: "task",
        label: "任务列表",
        icon: ListChecks,
        run: (text, selection) => toggleLinePrefix(text, selection, "task"),
      },
      {
        id: "quote",
        label: "引用",
        icon: Quote,
        run: (text, selection) => toggleLinePrefix(text, selection, "quote"),
      },
    ],
  },
  {
    id: "block",
    label: "块级",
    tools: [
      {
        id: "codeblock",
        label: "代码块",
        icon: FileCode2,
        run: (text, selection) => insertBlock(text, selection, "```\n\n```", 4),
      },
      {
        id: "table",
        label: "表格",
        icon: Table,
        run: (text, selection) =>
          insertBlock(text, selection, "| 列一 | 列二 |\n| --- | --- |\n|  |  |", 2),
      },
      {
        id: "math",
        label: "公式",
        icon: Sigma,
        run: (text, selection) => insertBlock(text, selection, "$$\n\n$$", 3),
      },
      {
        id: "hr",
        label: "分割线",
        icon: Minus,
        run: (text, selection) => insertBlock(text, selection, "---"),
      },
    ],
  },
  {
    id: "insert",
    label: "插入",
    tools: [
      {
        id: "link",
        label: "链接",
        icon: Link2,
        run: (text, selection) => insertLink(text, selection),
      },
      {
        id: "image",
        label: "图片",
        icon: ImageIcon,
        run: (text, selection) => insertImage(text, selection),
      },
    ],
  },
];

/**
 * Markdown 源码编辑器：格式化工具栏、快捷键、列表续写、缩进与状态栏。
 * 保持原生 textarea 作为输入面，所有变换都产出合法 Markdown。
 */
export default function MarkdownEditor({
  id,
  label,
  value,
  onChange,
  placeholder,
  onSave,
  toolbar = true,
  formatToolbar = true,
  formatLabel = "Markdown",
  toolbarExtra,
  statusExtra,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  onSave?: () => void;
  toolbar?: boolean;
  formatToolbar?: boolean;
  formatLabel?: string;
  toolbarExtra?: ReactNode;
  statusExtra?: ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<(EditSelection & { scroll?: boolean }) | null>(null);
  const [tick, setTick] = useState(0);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [outlineOpen, setOutlineOpen] = useState(false);

  const stats = useMemo(() => documentStats(value), [value]);
  const headings = useMemo(() => (outlineOpen ? outline(value) : []), [value, outlineOpen]);

  /** 跳到指定行并选中整行，便于直接改写标题。 */
  const jumpToLine = (line: number) => {
    const el = ref.current;
    if (!el) return;
    const lines = el.value.split("\n");
    let start = 0;
    for (let index = 0; index < line - 1 && index < lines.length; index += 1)
      start += lines[index].length + 1;
    const end = start + (lines[line - 1]?.length ?? 0);
    pending.current = { start, end, scroll: true };
    setTick((n) => n + 1);
  };

  const readSelection = (): EditSelection => {
    const el = ref.current;
    return el
      ? { start: el.selectionStart, end: el.selectionEnd }
      : { start: value.length, end: value.length };
  };

  const apply = (result: EditResult) => {
    pending.current = result.selection;
    setTick((n) => n + 1);
    if (result.text !== value) onChange(result.text);
  };

  // 变换后把光标放回新位置；value 未变时靠 tick 兜底。
  useLayoutEffect(() => {
    const el = ref.current;
    const next = pending.current;
    if (!el || !next) return;
    pending.current = null;
    el.focus();
    el.setSelectionRange(next.start, next.end);
    setCursor(cursorPosition(el.value, next.start));
    if (next.scroll) {
      // 大纲跳转：把目标行滚到编辑区中部。
      const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 24;
      el.scrollTop = Math.max(0, (cursorPosition(el.value, next.start).line - 1) * lineHeight - el.clientHeight / 2);
    }
  }, [value, tick]);

  const syncCursor = () => {
    const el = ref.current;
    if (el) setCursor(cursorPosition(el.value, el.selectionStart));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (mod && !event.altKey) {
      const tool =
        key === "b"
          ? "bold"
          : key === "i"
            ? "italic"
            : key === "e"
              ? "code"
              : key === "x" && event.shiftKey
                ? "strike"
                : null;
      if (tool) {
        event.preventDefault();
        const found = TOOL_GROUPS.flatMap((group) => group.tools).find(
          (item) => item.id === tool,
        );
        if (found) apply(found.run(value, readSelection()));
        return;
      }
      if (key === "s") {
        event.preventDefault();
        event.stopPropagation();
        onSave?.();
        return;
      }
    }

    if (event.key === "Tab" && !mod && !event.altKey) {
      event.preventDefault();
      apply(indentLines(value, readSelection(), event.shiftKey ? -1 : 1));
      return;
    }

    if (event.key === "Enter" && !mod && !event.shiftKey && !event.altKey) {
      const result = continueList(value, readSelection());
      if (result.handled) {
        event.preventDefault();
        apply(result);
      }
    }
  };

  return (
    <div className="md-editor">
      {toolbar && (
        <div className="md-toolbar" role="toolbar" aria-label="Markdown 格式">
          {formatToolbar && TOOL_GROUPS.map((group) => (
            <div className="md-tool-group" key={group.id} role="group" aria-label={group.label}>
              {group.tools.map(({ id: toolId, label: toolLabel, hint, icon: Icon, run }) => (
                <button
                  key={toolId}
                  type="button"
                  className="md-tool"
                  aria-label={toolLabel}
                  title={hint ? `${toolLabel}（${hint}）` : toolLabel}
                  // 保持 textarea 的选区与焦点，避免点击工具栏丢失光标。
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => apply(run(value, readSelection()))}
                >
                  <Icon size={16} strokeWidth={1.7} />
                </button>
              ))}
            </div>
          ))}
          {formatToolbar && (
            <>
              <button
                type="button"
                className="md-tool md-tool-format"
                aria-label="整理格式"
                title="整理格式：补齐标题空格与空行，清理行尾空白"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => apply(formatDocument(value, readSelection()))}
              >
                <Wand2 size={16} strokeWidth={1.7} />
                <span>整理格式</span>
              </button>
              <button
                type="button"
                className="md-tool md-tool-outline"
                aria-label="大纲"
                aria-pressed={outlineOpen}
                title="大纲：列出标题并跳转"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setOutlineOpen((open) => !open)}
              >
                <ListTree size={16} strokeWidth={1.7} />
                <span>大纲</span>
              </button>
            </>
          )}
          {toolbarExtra}
        </div>
      )}
      {outlineOpen && (
        <nav className="md-outline" aria-label="文档大纲">
          {headings.length ? (
            headings.map((item) => (
              <button
                key={`${item.line}-${item.text}`}
                type="button"
                className={`md-outline-item level-${item.level}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => jumpToLine(item.line)}
              >
                <span className="md-outline-text">{item.text}</span>
                <span className="md-outline-line">{item.line}</span>
              </button>
            ))
          ) : (
            <p className="md-outline-empty">还没有标题。用 # 开头写一行即可出现在这里。</p>
          )}
        </nav>
      )}
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        ref={ref}
        className="md-source"
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        onSelect={syncCursor}
        onKeyUp={syncCursor}
        onClick={syncCursor}
      />
      <div className="md-statusbar">
        {statusExtra && <div className="status-extra">{statusExtra}</div>}
        <span>
          第 {cursor.line} 行，第 {cursor.column} 列
        </span>
        <span>{stats.words} 字</span>
        <span>{stats.paragraphs} 段</span>
        <span>{stats.lines} 行</span>
        <span>
          {stats.readingMinutes ? `约 ${stats.readingMinutes} 分钟读完` : "空文档"}
        </span>
        <span className="md-status-format">{formatLabel}</span>
      </div>
    </div>
  );
}
