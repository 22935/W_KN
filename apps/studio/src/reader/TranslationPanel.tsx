import { useState } from "react";
import { Check, Copy, Languages, NotebookPen } from "lucide-react";
import type { ContentDocument } from "../types";
import type { PdfSelection } from "./types";
import { makeTranslationPrompt } from "../lib/paper-reader.mjs";
import { Button } from "../components/Shared";

export default function TranslationPanel({
  doc,
  selection,
  onAdd,
  onDirty,
  notify,
}: {
  doc: ContentDocument;
  selection?: PdfSelection;
  onAdd: (content: string, selection?: PdfSelection) => void;
  onDirty: (dirty: boolean) => void;
  notify: (message: string) => void;
}) {
  const [source, setSource] = useState(selection?.text || "");
  const [target, setTarget] = useState("中文");
  const [result, setResult] = useState("");
  const [copied, setCopied] = useState(false);
  return (
    <div className="reader-translation-content">
      <span className="reader-manual-badge">
        <Languages size={14} />
        手动翻译 · 尚未连接模型
      </span>
      <h2>把原文，读成自己的理解</h2>
      <p className="reader-panel-description">
        先准备原文与提示，再将翻译结果带回保存。后续可接入你习惯的翻译服务。
      </p>
      <label>
        目标语言
        <select
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          <option>中文</option>
          <option>英文</option>
          <option>中英对照</option>
        </select>
      </label>
      <label>
        原文片段
        {selection?.page && (
          <span className="translation-source-page">
            第 {selection.page} 页
          </span>
        )}
        <textarea
          aria-label="待翻译原文"
          maxLength={30000}
          rows={6}
          value={source}
          onChange={(event) => {
            setSource(event.target.value);
            setCopied(false);
            onDirty(true);
          }}
          placeholder="在 PDF 中选择文字，或粘贴需要翻译的片段。"
        />
      </label>
      <Button
        secondary
        disabled={!source.trim()}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              makeTranslationPrompt(source, target, doc),
            );
            setCopied(true);
            notify("翻译提示已复制，可在你常用的工具中使用");
          } catch {
            notify("剪贴板不可用，请手动复制原文。");
          }
        }}
      >
        {copied ? <Check size={15} /> : <Copy size={15} />}
        {copied ? "提示已复制" : "复制翻译提示"}
      </Button>
      <label>
        带回翻译结果
        <textarea
          aria-label="手动翻译结果"
          maxLength={200000}
          rows={7}
          value={result}
          onChange={(event) => {
            setResult(event.target.value);
            onDirty(true);
          }}
          placeholder="将结果粘贴到这里，检查后保存为翻译笔记。"
        />
      </label>
      <Button
        disabled={!result.trim()}
        onClick={() =>
          onAdd(
            result,
            source.trim()
              ? {
                  text: source,
                  page: selection?.page || 0,
                  assetId: selection?.assetId || "",
                }
              : undefined,
          )
        }
      >
        <NotebookPen size={15} />
        保存为翻译笔记
      </Button>
      <p className="reader-translation-footnote">
        结果不会覆盖原文，也不会被标记为模型自动生成。
      </p>
    </div>
  );
}
