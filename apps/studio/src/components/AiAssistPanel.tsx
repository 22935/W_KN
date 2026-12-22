import { useState } from "react";
import { Copy, Feather, Languages, AlignLeft, X } from "lucide-react";
import type { Task } from "../types";
import { Button } from "./Shared";
import { api, errorText, downloadBlob } from "../api";

const ACTIONS = [
  ["polish", "文字润色", Feather],
  ["translate", "双语翻译", Languages],
  ["summary", "结构摘要", AlignLeft],
] as const;

const DEFAULT_PROMPT = "请保留原意、术语、公式和引用，改进以下文字的清晰度。";

// 写作辅助面板：并入编辑器，不占一级导航。
// 当前不向模型发送内容，只整理提示供复制、归档手动结果。
export default function AiAssistPanel({
  documentId,
  documentTitle,
  documentBody,
  templates,
  notify,
  reload,
  onClose,
}: {
  documentId: string | null;
  documentTitle: string;
  documentBody: string;
  templates: { id: string; title: string; body: string; kind: string }[];
  notify: (text: string) => void;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const [action, setAction] = useState<Task["action"]>("polish");
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [result, setResult] = useState("");
  const [saving, setSaving] = useState(false);

  const copyPrompt = async () => {
    const text = `${prompt}\n\n---\n\n${documentBody}`;
    try {
      await navigator.clipboard.writeText(text);
      notify("完整提示已复制");
    } catch {
      downloadBlob(new Blob([text]), "yanshan-prompt.txt");
      notify("剪贴板不可用，已下载提示文本");
    }
  };

  const save = async () => {
    if (!documentTitle.trim()) {
      notify("请先填写文档标题");
      return;
    }
    setSaving(true);
    try {
      await api<Task>("/v1/tasks", "POST", {
        title: `${documentTitle} · ${
          ACTIONS.find(([id]) => id === action)?.[1] ?? "辅助"
        }`,
        action,
        documentId,
        inputVersion: null,
        input: documentBody,
        prompt,
        result,
        status: result.trim() ? "manual-complete" : "pending",
      });
      await reload();
      notify("辅助记录已保存");
      onClose();
    } catch (error) {
      notify(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel ai-assist-panel" aria-label="写作辅助">
      <div className="section-heading">
        <h2>写作辅助</h2>
        <button className="icon-button" aria-label="关闭写作辅助" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <p className="caption">
        复制完整提示到常用的 AI 工具，再把结果粘贴回来保存。不会向模型发送内容。
      </p>
      <div className="action-options">
        {ACTIONS.map(([id, label, Icon]) => (
          <button
            key={id}
            className={action === id ? "active" : ""}
            onClick={() => setAction(id)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>
      <label>
        提示模板
        <select
          value=""
          onChange={(e) => {
            const template = templates.find((t) => t.id === e.target.value);
            if (template) setPrompt(template.body);
          }}
        >
          <option value="">选择模板…</option>
          {templates
            .filter((t) => t.kind === "prompt")
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
        </select>
      </label>
      <label>
        任务说明
        <textarea
          value={prompt}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </label>
      <label>
        导入结果
        <textarea
          value={result}
          rows={5}
          onChange={(e) => setResult(e.target.value)}
          placeholder="在外部 AI 工具完成后，把结果粘贴到这里。不会自动覆盖原文。"
        />
      </label>
      <div className="actions">
        <Button secondary onClick={() => void copyPrompt()}>
          <Copy size={15} />
          复制完整提示
        </Button>
        <Button onClick={() => void save()}>
          {saving ? "保存中…" : "保存记录"}
        </Button>
      </div>
    </section>
  );
}
