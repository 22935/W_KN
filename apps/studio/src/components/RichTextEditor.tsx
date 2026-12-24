import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Minus,
  Palette,
  Redo2,
  Strikethrough,
  Type,
  Underline,
  Undo2,
} from "lucide-react";
import type { RichTypography } from "@yanshan/content";
import {
  RICH_FONTS,
  RICH_SIZES,
  TYPOGRAPHY_LINE_HEIGHTS,
  TYPOGRAPHY_WIDTHS,
  htmlToPlainText,
  normalizeTypography,
  richTextStats,
  sanitizeRichHtml,
} from "../lib/rich-text.mjs";

const EMPTY_BLOCK = "<p><br></p>";
const BLOCK_PATTERN =
  /<(p|h[1-4]|blockquote|ul|ol|pre|div|hr|figure|table)\b/i;

/** 保证编辑面始终由块级元素承载：空文档给一个空段落，纯行内内容包进段落。 */
function normalizeForEditor(html: string) {
  const clean = sanitizeRichHtml(html || "");
  if (!clean.trim()) return EMPTY_BLOCK;
  if (BLOCK_PATTERN.test(clean)) return clean;
  return `<p>${clean}</p>`;
}

type BlockTag = "p" | "h1" | "h2" | "h3" | "blockquote";
type MenuId = "color" | "mark";

const TEXT_COLORS = [
  { value: "#2e333b", label: "墨黑" },
  { value: "#ca0c29", label: "朱红" },
  { value: "#d97706", label: "琥珀" },
  { value: "#059669", label: "松绿" },
  { value: "#2563eb", label: "靛蓝" },
  { value: "#7c3aed", label: "紫岚" },
  { value: "#db2777", label: "绯粉" },
  { value: "#6b7280", label: "烟灰" },
];
const HIGHLIGHT_COLORS = [
  { value: "transparent", label: "无高亮" },
  { value: "#fff3b0", label: "鹅黄" },
  { value: "#d8f5d0", label: "浅绿" },
  { value: "#d6ebff", label: "天蓝" },
  { value: "#ffd9e0", label: "桃粉" },
  { value: "#e8dcff", label: "薰衣草" },
  { value: "#ffe4c4", label: "杏色" },
];

/**
 * 随笔富文本编辑器：所见即所得，专注排版、格式与字体。
 * 正文以清洗后的 HTML 保存，文档级排版（字体、字号、行距、页宽）存入 metadata.typography。
 */
export default function RichTextEditor({
  id,
  label,
  value,
  onChange,
  typography: typographyProp,
  onTypographyChange,
  placeholder,
  onSave,
  toolbarExtra,
  statusExtra,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  typography?: RichTypography;
  onTypographyChange?: (next: RichTypography) => void;
  placeholder?: string;
  onSave?: () => void;
  toolbarExtra?: ReactNode;
  statusExtra?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const typography = normalizeTypography(typographyProp);
  const stats = useMemo(() => richTextStats(value), [value]);
  const isEmpty = useMemo(
    () => !htmlToPlainText(value) && !/<(img|hr)\b/i.test(value),
    [value],
  );
  const [active, setActive] = useState({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    ul: false,
    ol: false,
    justify: "left",
  });
  const [block, setBlock] = useState<BlockTag>("p");
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [typoOpen, setTypoOpen] = useState(false);

  // 外部内容变化（打开文档、载入快照/最新稿）时同步到编辑面；本地输入不回写，避免光标跳动。
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value === lastEmitted.current) return;
    const next = normalizeForEditor(value || "");
    if (el.innerHTML !== next) el.innerHTML = next;
    lastEmitted.current = value;
  }, [value]);

  useEffect(() => {
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
      document.execCommand("styleWithCSS", false, "false");
    } catch {
      // 个别浏览器不支持该命令时保持默认段落行为。
    }
    const remember = () => {
      const el = ref.current;
      const selection = window.getSelection();
      if (!el || !selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        savedRange.current = range.cloneRange();
      }
    };
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);

  const restoreSelection = () => {
    const el = ref.current;
    const range = savedRange.current;
    if (!el) return;
    el.focus();
    const selection = window.getSelection();
    if (range && el.contains(range.commonAncestorContainer) && selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  };

  const refreshActive = () => {
    const el = ref.current;
    const selection = window.getSelection();
    if (!el || !selection || !selection.rangeCount) return;
    if (!el.contains(selection.anchorNode)) return;
    setActive({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      strike: document.queryCommandState("strikeThrough"),
      ul: document.queryCommandState("insertUnorderedList"),
      ol: document.queryCommandState("insertOrderedList"),
      justify: document.queryCommandState("justifyCenter")
        ? "center"
        : document.queryCommandState("justifyRight")
          ? "right"
          : document.queryCommandState("justifyFull")
            ? "justify"
            : "left",
    });
    let node: Node | null = selection.anchorNode;
    while (node && node !== el) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = (node as HTMLElement).tagName.toLowerCase();
        if (tag === "blockquote" || tag === "h1" || tag === "h2" || tag === "h3") {
          setBlock(tag);
          return;
        }
        if (tag === "p" || tag === "div" || tag === "li" || tag === "pre") {
          setBlock("p");
          return;
        }
      }
      node = node.parentNode;
    }
    setBlock("p");
  };

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const meaningful = el.textContent?.trim() || el.querySelector("img,hr");
    const html = meaningful ? el.innerHTML : "";
    lastEmitted.current = html;
    onChange(html);
    refreshActive();
  };

  const run = (fn: () => void, css = false) => {
    const el = ref.current;
    if (!el) return;
    restoreSelection();
    document.execCommand("styleWithCSS", false, css ? "true" : "false");
    fn();
    document.execCommand("styleWithCSS", false, "false");
    emit();
  };

  /**
   * 字体与字号走浏览器的选区命令，跨段落选区会被正确拆分到每个块；
   * 再把浏览器产生的 <font> 标签换成携带精确 px 的内联样式。
   */
  const applyFontFamily = (css: string) => {
    const el = ref.current;
    if (!el) return;
    run(() => {
      document.execCommand("fontName", false, css);
      el.querySelectorAll("font[face]").forEach((font) => {
        const span = document.createElement("span");
        span.setAttribute(
          "style",
          `font-family:${font.getAttribute("face") || css}`,
        );
        while (font.firstChild) span.appendChild(font.firstChild);
        font.replaceWith(span);
      });
    }, true);
  };
  const applyFontSize = (size: number) => {
    const el = ref.current;
    if (!el) return;
    run(() => {
      document.execCommand("fontSize", false, "7");
      el.querySelectorAll('font[size="7"]').forEach((font) => {
        const span = document.createElement("span");
        span.setAttribute("style", `font-size:${size}px`);
        while (font.firstChild) span.appendChild(font.firstChild);
        font.replaceWith(span);
      });
    });
  };

  const applyBlock = (tag: BlockTag) => {
    run(() => document.execCommand("formatBlock", false, `<${tag}>`));
  };

  const undo = () => {
    ref.current?.focus();
    document.execCommand("undo");
    window.setTimeout(emit, 0);
  };
  const redo = () => {
    ref.current?.focus();
    document.execCommand("redo");
    window.setTimeout(emit, 0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      onSave?.();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
    emit();
  };

  const toggle = (cmd: string) => run(() => document.execCommand(cmd));

  const applyColor = (color: string) => {
    run(() => document.execCommand("foreColor", false, color), true);
    setMenu(null);
  };
  const applyHighlight = (color: string) => {
    run(
      () =>
        document.execCommand(
          "hiliteColor",
          false,
          color === "transparent" ? "transparent" : color,
        ),
      true,
    );
    setMenu(null);
  };

  const updateTypography = (patch: Partial<RichTypography>) => {
    onTypographyChange?.({ ...typography, ...patch });
  };

  const surfaceStyle = {
    "--rich-font": RICH_FONTS[typography.font].css,
    "--rich-size": `${typography.size}px`,
    "--rich-line": String(typography.lineHeight),
  } as CSSProperties;

  const toolClass = (on: boolean) =>
    "md-tool rich-tool" + (on ? " is-active" : "");

  return (
    <div className="md-editor rich-editor">
      <div className="md-toolbar rich-toolbar" role="toolbar" aria-label="随笔排版">
        <div className="md-tool-group rich-group" role="group" aria-label="历史">
          <button
            type="button"
            className="md-tool rich-tool"
            aria-label="撤销"
            title="撤销（Ctrl+Z）"
            onMouseDown={(event) => event.preventDefault()}
            onClick={undo}
          >
            <Undo2 size={16} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="md-tool rich-tool"
            aria-label="重做"
            title="重做（Ctrl+Shift+Z）"
            onMouseDown={(event) => event.preventDefault()}
            onClick={redo}
          >
            <Redo2 size={16} strokeWidth={1.7} />
          </button>
        </div>

        <div className="md-tool-group rich-group" role="group" aria-label="段落与字体">
          <label className="rich-select-wrap">
            <span className="sr-only">段落样式</span>
            <select
              className="rich-select"
              aria-label="段落样式"
              value={block}
              onChange={(event) => applyBlock(event.target.value as BlockTag)}
            >
              <option value="p">正文</option>
              <option value="h1">一级标题</option>
              <option value="h2">二级标题</option>
              <option value="h3">三级标题</option>
              <option value="blockquote">引用</option>
            </select>
          </label>
          <label className="rich-select-wrap">
            <span className="sr-only">字体</span>
            <select
              className="rich-select"
              aria-label="字体"
              value=""
              title="选中文字的字体"
              onChange={(event) => {
                const key = event.target.value;
                event.target.value = "";
                const font = RICH_FONTS[key as keyof typeof RICH_FONTS];
                if (font) applyFontFamily(font.css);
              }}
            >
              <option value="">字体</option>
              {Object.entries(RICH_FONTS).map(([key, item]) => (
                <option key={key} value={key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="rich-select-wrap">
            <span className="sr-only">字号</span>
            <select
              className="rich-select rich-select-size"
              aria-label="字号"
              value=""
              title="选中文字的字号"
              onChange={(event) => {
                const size = Number(event.target.value);
                event.target.value = "";
                if (Number.isFinite(size) && size > 0) applyFontSize(size);
              }}
            >
              <option value="">字号</option>
              {RICH_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}px
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="md-tool-group rich-group" role="group" aria-label="强调">
          <button
            type="button"
            className={toolClass(active.bold)}
            aria-label="加粗"
            aria-pressed={active.bold}
            title="加粗（Ctrl+B）"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle("bold")}
          >
            <Bold size={16} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className={toolClass(active.italic)}
            aria-label="斜体"
            aria-pressed={active.italic}
            title="斜体（Ctrl+I）"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle("italic")}
          >
            <Italic size={16} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className={toolClass(active.underline)}
            aria-label="下划线"
            aria-pressed={active.underline}
            title="下划线（Ctrl+U）"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle("underline")}
          >
            <Underline size={16} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className={toolClass(active.strike)}
            aria-label="删除线"
            aria-pressed={active.strike}
            title="删除线"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle("strikeThrough")}
          >
            <Strikethrough size={16} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="md-tool rich-tool"
            aria-label="清除格式"
            title="清除选中文字的格式"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(() => document.execCommand("removeFormat"))}
          >
            <Eraser size={16} strokeWidth={1.7} />
          </button>
        </div>

        <div className="md-tool-group rich-group" role="group" aria-label="颜色">
          <div className="rich-popover-wrap">
            <button
              type="button"
              className="md-tool rich-tool"
              aria-label="文字颜色"
              aria-expanded={menu === "color"}
              title="文字颜色"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setMenu(menu === "color" ? null : "color")}
            >
              <Palette size={16} strokeWidth={1.7} />
            </button>
            {menu === "color" && (
              <div className="rich-popover" role="menu" aria-label="文字颜色">
                {TEXT_COLORS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="menuitem"
                    className="rich-swatch"
                    aria-label={item.label}
                    title={item.label}
                    style={{ background: item.value }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyColor(item.value)}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="rich-popover-wrap">
            <button
              type="button"
              className="md-tool rich-tool"
              aria-label="高亮"
              aria-expanded={menu === "mark"}
              title="文字高亮"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setMenu(menu === "mark" ? null : "mark")}
            >
              <Highlighter size={16} strokeWidth={1.7} />
            </button>
            {menu === "mark" && (
              <div className="rich-popover" role="menu" aria-label="文字高亮">
                {HIGHLIGHT_COLORS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="menuitem"
                    className={"rich-swatch" + (item.value === "transparent" ? " is-none" : "")}
                    aria-label={item.label}
                    title={item.label}
                    style={{
                      background:
                        item.value === "transparent"
                          ? "linear-gradient(135deg,#fff 45%,#e2e6eb 45%,#e2e6eb 55%,#fff 55%)"
                          : item.value,
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyHighlight(item.value)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="md-tool-group rich-group" role="group" aria-label="对齐">
          {(
            [
              ["left", "左对齐", "justifyLeft", AlignLeft],
              ["center", "居中", "justifyCenter", AlignCenter],
              ["right", "右对齐", "justifyRight", AlignRight],
              ["justify", "两端对齐", "justifyFull", AlignJustify],
            ] as const
          ).map(([id, text, cmd, Icon]) => (
            <button
              key={id}
              type="button"
              className={toolClass(active.justify === id && id !== "left")}
              aria-label={text}
              aria-pressed={active.justify === id}
              title={text}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(() => document.execCommand(cmd))}
            >
              <Icon size={16} strokeWidth={1.7} />
            </button>
          ))}
        </div>

        <div className="md-tool-group rich-group" role="group" aria-label="列表与分割">
          <button
            type="button"
            className={toolClass(active.ul)}
            aria-label="无序列表"
            aria-pressed={active.ul}
            title="无序列表"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle("insertUnorderedList")}
          >
            <List size={16} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className={toolClass(active.ol)}
            aria-label="有序列表"
            aria-pressed={active.ol}
            title="有序列表"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle("insertOrderedList")}
          >
            <ListOrdered size={16} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="md-tool rich-tool"
            aria-label="分割线"
            title="插入分割线"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(() => document.execCommand("insertHorizontalRule"))}
          >
            <Minus size={16} strokeWidth={1.7} />
          </button>
        </div>

        <div className="rich-typo-wrap">
          <button
            type="button"
            className="md-tool rich-tool rich-typo-trigger"
            aria-label="排版"
            aria-expanded={typoOpen}
            title="文档排版：正文字体、字号、行距与页宽"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setTypoOpen((open) => !open)}
          >
            <Type size={16} strokeWidth={1.7} />
            <span>排版</span>
          </button>
          {typoOpen && (
            <div className="rich-typo-panel" role="dialog" aria-label="文档排版">
              <label>
                正文字体
                <select
                  aria-label="正文字体"
                  value={typography.font}
                  onChange={(event) =>
                    updateTypography({
                      font: event.target.value as RichTypography["font"],
                    })
                  }
                >
                  {Object.entries(RICH_FONTS).map(([key, item]) => (
                    <option key={key} value={key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                正文字号
                <select
                  aria-label="正文字号"
                  value={typography.size}
                  onChange={(event) =>
                    updateTypography({ size: Number(event.target.value) })
                  }
                >
                  {RICH_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}px
                    </option>
                  ))}
                </select>
              </label>
              <label>
                行距
                <select
                  aria-label="行距"
                  value={typography.lineHeight}
                  onChange={(event) =>
                    updateTypography({ lineHeight: Number(event.target.value) })
                  }
                >
                  {TYPOGRAPHY_LINE_HEIGHTS.map((value) => (
                    <option key={value} value={value}>
                      {value} 倍
                    </option>
                  ))}
                </select>
              </label>
              <label>
                页宽
                <select
                  aria-label="页宽"
                  value={typography.width}
                  onChange={(event) =>
                    updateTypography({
                      width: event.target.value as RichTypography["width"],
                    })
                  }
                >
                  <option value="normal">标准（760px）</option>
                  <option value="wide">宽幅（960px）</option>
                </select>
              </label>
              <p className="rich-typo-note">
                排版设置随文档保存；工具栏的字体与字号只作用于选中文字。
              </p>
            </div>
          )}
        </div>

        {toolbarExtra}
      </div>

      <div className="rich-stage">
        <div
          className="rich-paper"
          data-width={typography.width}
          style={{ "--rich-width": TYPOGRAPHY_WIDTHS[typography.width] } as CSSProperties}
        >
          <label className="sr-only" htmlFor={id}>
            {label}
          </label>
          <div
            id={id}
            ref={ref}
            className={"rich-surface" + (isEmpty ? " is-empty" : "")}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={label}
            data-placeholder={placeholder}
            data-font={typography.font}
            data-size={typography.size}
            data-line-height={typography.lineHeight}
            spellCheck={false}
            style={surfaceStyle}
            onInput={emit}
            onKeyDown={handleKeyDown}
            onKeyUp={refreshActive}
            onMouseUp={refreshActive}
            onFocus={refreshActive}
            onBlur={() => {
              setMenu(null);
            }}
            onPaste={handlePaste}
          />
        </div>
      </div>

      <div className="md-statusbar rich-statusbar">
        {statusExtra && <div className="status-extra">{statusExtra}</div>}
        <span>正文 {stats.paragraphs} 段</span>
        <span>{stats.words} 字</span>
        <span>{stats.lines} 行</span>
        <span>
          {stats.readingMinutes ? `约 ${stats.readingMinutes} 分钟读完` : "空文档"}
        </span>
        <span className="md-status-format">随笔</span>
      </div>
    </div>
  );
}
