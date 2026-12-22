import { useState } from "react";
import { Github, GitBranch, Upload } from "lucide-react";
import type { ViewProps } from "../types";
import { Header, Button, External, Empty } from "../components/Shared";
import { api, errorText } from "../api";
import MigrationPanel from "../publish/MigrationPanel";
import AccountsPanel from "../publish/AccountsPanel";
import DeliveryPanel from "../publish/DeliveryPanel";
import { useDelivery } from "../publish/useDelivery";
import "../publish/publish.css";

// One publishing surface: repository sync, migration, accounts and delivery all live here.
// embedded=true 时作为设置页内的区块渲染，不自带页面标题。
export default function Publish({
  state,
  notify,
  reload,
  open,
  embedded = false,
}: ViewProps & { embedded?: boolean }) {
  const delivery = useDelivery(notify);
  const [result, setResult] = useState("");
  const docs = state.documents.filter((doc) => doc.metadata.publicId);

  const sync = async () => {
    if (
      !confirm(
        "提交公开内容并推送当前 Git 分支到 GitHub / Gitee？请先核对文章版本。",
      )
    )
      return;
    try {
      const res = await api<{ message: string }>(
        "/v1/publish/sync",
        "POST",
        {},
      );
      setResult(res.message);
      notify(res.message);
      await reload();
    } catch (cause) {
      notify(errorText(cause));
    }
  };

  return (
    <>
      {embedded ? (
        <div className="section-heading">
          <h2>发布与同步</h2>
          <External href="https://github.com/22935/W_KN/actions">
            查看站点部署
          </External>
        </div>
      ) : (
        <Header title="发布中心">
          <External href="https://github.com/22935/W_KN/actions">
            查看站点部署
          </External>
        </Header>
      )}
      <div className="publish-grid">
        <section className="panel git-panel">
          <div className="section-heading">
            <h2>
              <GitBranch size={20} /> 仓库同步
            </h2>
            <span className="capability-label">GitHub + Gitee</span>
          </div>
          <p>
            将已导出的文章与引用图片提交到当前分支，再分别推送到两个远端。源码推送与
            Pages 部署各自核对。
          </p>
          <pre className="git-output">
            {state.git.status || "仓库没有未提交的内容变更"}
          </pre>
          <Button disabled={!state.git.hasRemote} onClick={sync}>
            <Upload size={16} />
            提交公开内容并同步
          </Button>
          {result && (
            <p className="inline-report" role="status">
              {result}
            </p>
          )}
        </section>
        <AccountsPanel
          platforms={delivery.platforms}
          accounts={delivery.accounts}
          notify={notify}
          onChanged={delivery.reload}
        />
      </div>
      <MigrationPanel notify={notify} onImported={reload} />
      <DeliveryPanel
        state={state.documents}
        accounts={delivery.accounts}
        jobs={delivery.jobs}
        notify={notify}
        refresh={delivery.refresh}
      />
      <div className="section-heading">
        <div>
          <p className="eyebrow">PUBLIC EXPORTS</p>
          <h2>已写入公开目录</h2>
        </div>
        <span className="caption">{docs.length} 份内容</span>
      </div>
      {docs.length ? (
        <div className="document-rows">
          {docs.map((doc) => (
            <button
              className="document-row"
              key={doc.id}
              onClick={() => open(doc)}
            >
              <Github size={20} />
              <div>
                <h3>{doc.title}</h3>
                <p>
                  {doc.metadata.publicId} · 当前编辑版本 v{doc.version}
                </p>
              </div>
              <span className="type-label">公开源文件</span>
            </button>
          ))}
        </div>
      ) : (
        <Empty
          title="还没有公开导出"
          text="在写作页保存并核对后，选择写入公开目录。"
        />
      )}
    </>
  );
}
