import { useEffect, useRef, useState } from "react";
import type { ViewProps, WorkItem } from "../types";
import { api } from "../api";
export type WorkDraft = Pick<
  WorkItem,
  | "title"
  | "notes"
  | "scheduledDate"
  | "scheduledTime"
  | "priority"
  | "status"
  | "projectId"
  | "documentId"
> &
  Partial<Pick<WorkItem, "id" | "version">>;
export function useWorkItems({
  state,
  reload,
  notify,
}: Pick<ViewProps, "state" | "reload" | "notify">) {
  const [items, setItems] = useState(state.workItems || []);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => setItems(state.workItems || []), [state.workItems]);
  const refresh = async () => {
    try {
      await reload();
    } catch {
      notify("任务已保存，工作台刷新失败，可稍后重新读取。");
    }
  };
  const save = async (draft: WorkDraft) => {
    if (lock.current) throw new Error("正在保存，请稍候");
    lock.current = true;
    setBusy(true);
    try {
      const saved = await api<WorkItem>(
        draft.id ? "/v1/work-items/" + draft.id : "/v1/work-items",
        draft.id ? "PUT" : "POST",
        { ...draft, expectedVersion: draft.version },
      );
      setItems((current) => [
        saved,
        ...current.filter((item) => item.id !== saved.id),
      ]);
      await refresh();
      return saved;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const remove = async (item: WorkItem) => {
    if (lock.current) throw new Error("正在保存，请稍候");
    lock.current = true;
    setBusy(true);
    try {
      await api("/v1/work-items/" + item.id, "DELETE", {
        expectedVersion: item.version,
      });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      await refresh();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { items, busy, save, remove };
}
