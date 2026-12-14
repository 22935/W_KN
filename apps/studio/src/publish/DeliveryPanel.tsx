import { useState } from "react";
import { PackageCheck, RefreshCw, Send, Share2 } from "lucide-react";
import { api, download, errorText } from "../api";
import type { Account, ContentDocument, DeliveryJob } from "../types";
import { Button, Empty, Modal } from "../components/Shared";
import {
  deliveryFileNames,
  deliveryStatusLabels,
  deliveryStatusTone,
} from "./useDelivery";

// Delivery records keep their own post snapshot, so later edits never rewrite history.
export default function DeliveryPanel({
  state,
  accounts,
  jobs,
  notify,
  refresh,
}: {
  state: ContentDocument[];
  accounts: Account[];
  jobs: DeliveryJob[];
  notify: (text: string) => void;
  refresh: () => Promise<void>;
}) {
  const documents = state.filter(
    (document) => !document.metadata.sample && document.status !== "archived",
  );
  const [documentId, setDocumentId] = useState("");
  const [mode, setMode] = useState<"package" | "browser">("package");
  const [targets, setTargets] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<DeliveryJob | null>(null);
  const [remoteUrl, setRemoteUrl] = useState("");
  const [error, setError] = useState("");

  const chosen = documents.some((document) => document.id === documentId)
    ? documentId
    : (documents[0]?.id ?? "");

  const create = async () => {
    if (!chosen) return notify("还没有可分发的内容，请先在内容库保存文章");
    if (!targets.length) return notify("请至少选择一个目标账号");
    try {
      const result = await api<{ message: string }>("/v1/deliveries", "POST", {
        documentId: chosen,
        accounts: targets,
        mode,
      });
      notify(result.message);
      await refresh();
    } catch (cause) {
      notify(errorText(cause));
    }
  };

  const recordLink = async () => {
    if (!confirming) return;
    try {
      const result = await api<DeliveryJob>(
        `/v1/deliveries/${confirming.id}/confirm`,
        "POST",
        { url: remoteUrl },
      );
      notify(result.message);
      setConfirming(null);
      setRemoteUrl("");
      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    }
  };

  const retry = async (job: DeliveryJob) => {
    if (
      !window.confirm(
        "已核对远端不会重复发布？确认后该任务可重新准备交付文件。",
      )
    )
      return;
    try {
      const result = await api<{ message: string }>(
        `/v1/deliveries/${job.id}/retry`,
        "POST",
        { confirmed: true },
      );
      notify(result.message);
      await refresh();
    } catch (cause) {
      notify(errorText(cause));
    }
  };

  const handoff = async (job: DeliveryJob) => {
    try {
      const result = await api<{ url: string; message: string }>(
        `/v1/deliveries/${job.id}/handoff`,
        "POST",
        {},
      );
      window.open(result.url, "_blank", "noopener,noreferrer");
      notify(result.message);
    } catch (cause) {
      notify(errorText(cause));
    }
  };

  return (
    <section className="panel publish-panel">
      <h2>
        <PackageCheck size={19} /> 多平台分发
      </h2>
      <div className="publish-columns">
        <div className="publish-field">
          <span>选择内容</span>
          <select
            value={chosen}
            onChange={(event) => setDocumentId(event.target.value)}
          >
            {documents.map((document) => (
              <option key={document.id} value={document.id}>
                {document.title}
              </option>
            ))}
          </select>
        </div>
        <div className="publish-field">
          <span>执行方式</span>
          <select
            value={mode}
            onChange={(event) =>
              setMode(event.target.value as "package" | "browser")
            }
          >
            <option value="package">生成分发交付包（稳定）</option>
            <option value="browser">浏览器辅助填入（实验）</option>
          </select>
        </div>
      </div>
      <div className="publish-field">
        <span>目标账号，可多选</span>
        {accounts.length ? (
          <div className="target-list">
            {accounts.map((account) => (
              <label key={account.id}>
                <input
                  type="checkbox"
                  checked={targets.includes(account.id)}
                  onChange={(event) =>
                    setTargets((current) =>
                      event.target.checked
                        ? [...current, account.id]
                        : current.filter((id) => id !== account.id),
                    )
                  }
                />
                {account.name}
              </label>
            ))}
          </div>
        ) : (
          <p className="caption">还没有账号，请先在上方添加。</p>
        )}
      </div>
      <div className="publish-row">
        <Button
          onClick={create}
          disabled={!documents.length || !targets.length}
        >
          <Send size={15} /> 准备分发
        </Button>
        <Button onClick={refresh} secondary>
          <RefreshCw size={15} /> 更新进度
        </Button>
      </div>
      <p className="caption">
        同内容、同账号的任务自动去重。编辑器填入不等于保存或发布。
      </p>
      {jobs.length ? (
        <ul className="job-list">
          {jobs.map((job) => (
            <li className="job-card" key={job.id}>
              <header>
                <h3>{job.title}</h3>
                <span
                  className={`delivery-badge ${deliveryStatusTone(job.status)}`}
                >
                  {deliveryStatusLabels[job.status]}
                </span>
              </header>
              <p>
                {job.accountName} ·{" "}
                {job.mode === "browser" ? "浏览器填入" : "交付包"}
                {job.remoteUrl ? ` · ${job.remoteUrl}` : ""}
              </p>
              <p>{job.message}</p>
              {job.warnings.map((warning) => (
                <p className="job-warning" key={warning}>
                  {warning}
                </p>
              ))}
              <footer>
                {deliveryFileNames.map((name) => (
                  <Button
                    key={name}
                    secondary
                    onClick={() =>
                      void download(
                        `/v1/deliveries/${job.id}/files/${name}`,
                        name,
                      ).catch((cause: unknown) => notify(errorText(cause)))
                    }
                  >
                    {name}
                  </Button>
                ))}
                <Button
                  secondary
                  onClick={() => {
                    setConfirming(job);
                    setRemoteUrl(job.remoteUrl || "");
                    setError("");
                  }}
                >
                  记录已发布地址
                </Button>
                {!["queued", "running", "confirmed-by-author"].includes(
                  job.status,
                ) && (
                  <Button secondary onClick={() => void retry(job)}>
                    重新准备
                  </Button>
                )}
                <Button secondary onClick={() => void handoff(job)}>
                  <Share2 size={15} /> 转交同步助手
                </Button>
              </footer>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="还没有分发任务"
          text="选择内容与账号后准备交付文件，逐个目标核对结果。"
        />
      )}
      {confirming && (
        <Modal label="记录已发布地址" onClose={() => setConfirming(null)}>
          <div className="section-heading">
            <h2>记录已发布地址</h2>
            <Button onClick={() => setConfirming(null)} secondary>
              关闭
            </Button>
          </div>
          <div className="publish-field">
            <span>最终文章链接</span>
            <input
              value={remoteUrl}
              onChange={(event) => {
                setRemoteUrl(event.target.value);
                setError("");
              }}
              placeholder="https://..."
            />
          </div>
          {error && (
            <p className="inline-report" role="alert">
              {error}
            </p>
          )}
          <p className="caption">
            请亲自确认链接正确且对应目标账号。记录标记为作者确认，系统未独立核验远端可见性。
          </p>
          <Button onClick={recordLink}>我已核对，记录地址</Button>
        </Modal>
      )}
      <p className="publish-note">
        浏览器填入与文件准备不代表远端发布成功。图片上传、验证码与最终提交可能仍需人工接续。
      </p>
    </section>
  );
}
