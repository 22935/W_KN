import { useRef, useState } from "react";
import type { ContentDocument, ViewProps } from "../types";
import type { PaperReaderState } from "@yanshan/content";
import { api, ApiError, errorText } from "../api";
import { getReaderState } from "../lib/paper-reader.mjs";

function blankPaper(): ContentDocument {
  const now = new Date().toISOString();
  return {
    id: "",
    schemaVersion: 1,
    version: 0,
    title: "",
    kind: "paper",
    format: "markdown",
    body: "",
    description: "",
    tags: [],
    projectId: null,
    status: "draft",
    assetIds: [],
    metadata: {},
    createdAt: now,
    updatedAt: now,
  };
}

export function usePaperSession({
  initial,
  reload,
  notify,
}: Pick<ViewProps, "reload" | "notify"> & { initial: ContentDocument | null }) {
  const [doc, setDoc] = useState<ContentDocument>(
    () => initial || blankPaper(),
  );
  const current = useRef(doc);
  const [dirty, markDirty] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const sequence = useRef(0);
  const [conflict, setConflict] = useState<ContentDocument | null>(null);

  const patch = (changes: Partial<ContentDocument>) => {
    current.current = { ...current.current, ...changes };
    sequence.current++;
    setDoc(current.current);
    markDirty(true);
  };
  const patchReader = (changes: Partial<PaperReaderState>) =>
    patch({
      metadata: {
        ...current.current.metadata,
        reader: { ...getReaderState(current.current.metadata), ...changes },
      },
    });
  const persist = async (next = current.current, copy = false) => {
    if (saving.current) return null;
    saving.current = true;
    setBusy(true);
    if (next !== current.current) {
      current.current = next;
      sequence.current++;
      setDoc(next);
      markDirty(true);
    }
    const captured = sequence.current;
    const payload = {
      ...next,
      title: next.title.trim() || "未命名阅读论文",
      kind: "paper",
    };
    try {
      const saved = await api<ContentDocument>(
        !copy && next.id ? "/v1/documents/" + next.id : "/v1/documents",
        !copy && next.id ? "PUT" : "POST",
        { ...payload, expectedVersion: next.version },
      );
      if (captured === sequence.current) {
        current.current = saved;
        setDoc(saved);
        markDirty(false);
      } else {
        current.current = {
          ...current.current,
          id: saved.id,
          version: saved.version,
          createdAt: saved.createdAt,
        };
        setDoc(current.current);
      }
      setConflict(null);
      try {
        await reload();
      } catch {
        notify("文献已保存，列表刷新失败。可稍后重新读取。");
        return saved;
      }
      notify(copy ? "已另存为文献副本" : "文献与阅读笔记已保存");
      return saved;
    } catch (cause) {
      markDirty(true);
      if (cause instanceof ApiError && cause.status === 409 && next.id) {
        try {
          setConflict(await api<ContentDocument>("/v1/documents/" + next.id));
        } catch {
          /* Local changes remain intact. */
        }
        notify("文献存在版本冲突，已保留当前修改");
      } else notify(errorText(cause));
      return null;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const loadLatest = () => {
    if (!conflict) return;
    current.current = conflict;
    setDoc(conflict);
    markDirty(false);
    setConflict(null);
  };
  return {
    doc,
    current,
    reader: getReaderState(doc.metadata),
    dirty,
    busy,
    patch,
    patchReader,
    persist,
    conflict,
    setConflict,
    loadLatest,
  };
}
