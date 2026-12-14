import { useEffect, useState } from "react";
import { api, errorText } from "../api";
import type {
  Account,
  DeliveryJob,
  DeliveryStatus,
  PlatformEntry,
} from "../types";

export const deliveryStatusLabels: Record<DeliveryStatus, string> = {
  queued: "排队中",
  running: "准备中",
  prepared: "交付文件已准备",
  "needs-manual": "待人工接续",
  "needs-review": "编辑器待核对",
  "needs-verification": "中断待核验",
  failed: "准备失败",
  "confirmed-by-author": "作者确认已发布",
};

// Preparation never reads as publication: only the author's own confirmation is success.
export const deliveryStatusTone = (status: DeliveryStatus) =>
  status === "prepared" || status === "confirmed-by-author"
    ? "is-success"
    : status === "failed"
      ? "is-danger"
      : ["needs-manual", "needs-review", "needs-verification"].includes(status)
        ? "is-warning"
        : "";

export const deliveryFileNames = [
  "article.md",
  "article.html",
  "manifest.json",
  "article.zip",
] as const;

export function useDelivery(notify: (text: string) => void) {
  const [platforms, setPlatforms] = useState<PlatformEntry[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [jobs, setJobs] = useState<DeliveryJob[]>([]);
  const [loading, setLoading] = useState(true);
  const reload = async () => {
    try {
      const [entries, accountList, jobList] = await Promise.all([
        api<PlatformEntry[]>("/v1/delivery/platforms"),
        api<Account[]>("/v1/accounts"),
        api<DeliveryJob[]>("/v1/deliveries"),
      ]);
      setPlatforms(entries);
      setAccounts(accountList);
      setJobs(jobList);
      setLoading(false);
    } catch (cause) {
      setLoading(false);
      notify(errorText(cause));
    }
  };
  useEffect(() => {
    void reload();
    // Dependencies are stable through notify; reload identity is not needed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const refresh = async () => {
    try {
      setJobs(await api<DeliveryJob[]>("/v1/deliveries"));
    } catch (cause) {
      notify(errorText(cause));
    }
  };
  // Progress is polled only while a task is actually running.
  useEffect(() => {
    if (!jobs.some((job) => ["queued", "running"].includes(job.status))) return;
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);
  return { platforms, accounts, jobs, loading, reload, refresh };
}
