import { useRef, useState } from "react";
import { Download, Search } from "lucide-react";
import { api, errorText } from "../api";
import type { ContentDocument, MigrationReport } from "../types";
import { Button } from "../components/Shared";

interface ImportResult {
  document: ContentDocument;
  duplicate: boolean;
  warnings: string[];
  message: string;
}
interface Discovered {
  url: string;
  title: string;
}

// Migration is deliberately manual: nothing is fetched outside the CSDN allow list.
export default function MigrationPanel({
  notify,
  onImported,
}: {
  notify: (text: string) => void;
  onImported: () => Promise<void>;
}) {
  const [homepage, setHomepage] = useState("");
  const [articles, setArticles] = useState<Discovered[]>([]);
  const [discovery, setDiscovery] = useState("");
  const [links, setLinks] = useState("");
  const [downloadImages, setDownloadImages] = useState(true);
  const [source, setSource] = useState("");
  const [reports, setReports] = useState<MigrationReport[]>([]);
  const [busy, setBusy] = useState(false);
  const files = useRef<HTMLInputElement>(null);

  const report = (entry: MigrationReport) =>
    setReports((current) => [entry, ...current].slice(0, 40));

  const run = async (body: Record<string, unknown>, name: string) => {
    setBusy(true);
    try {
      const result = await api<ImportResult>(
        "/v1/migration/import",
        "POST",
        body,
      );
      report({
        name,
        ok: true,
        message: result.message,
        warnings: result.warnings,
      });
      await onImported();
      return result;
    } catch (cause) {
      report({ name, ok: false, message: errorText(cause), warnings: [] });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const discover = async () => {
    setBusy(true);
    try {
      const result = await api<{ articles: Discovered[]; message: string }>(
        "/v1/migration/discover",
        "POST",
        { url: homepage },
      );
      setArticles(result.articles);
      setDiscovery(result.message);
    } catch (cause) {
      setDiscovery(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const importLinks = async () => {
    const targets = links
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!targets.length) return notify("请先粘贴至少一条 CSDN 文章详情链接");
    for (const url of targets) await run({ url, downloadImages }, url);
    setLinks("");
  };

  const importFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    for (const file of Array.from(list)) {
      const text = await file.text();
      const markdown = /\.(md|markdown)$/i.test(file.name);
      if (!markdown && !source.trim()) {
        report({
          name: file.name,
          ok: false,
          message: "导入 HTML 前请先填写对应的 CSDN 来源链接",
          warnings: [],
        });
        continue;
      }
      await run(
        markdown
          ? {
              format: "markdown",
              content: text,
              filename: file.name,
              downloadImages,
            }
          : { url: source.trim(), content: text, downloadImages },
        file.name,
      );
    }
    if (files.current) files.current.value = "";
  };

  return (
    <section className="panel publish-panel">
      <h2>
        <Download size={19} /> 内容迁移
      </h2>
      <p className="caption">
        迁移自己的 CSDN 文章，或导入已有的 Markdown / HTML
        文件。重复来源保留已有草稿，不会覆盖本地修改。
      </p>
      <div className="publish-columns">
        <div className="publish-field">
          <span>CSDN 主页</span>
          <div className="publish-row">
            <input
              value={homepage}
              onChange={(event) => setHomepage(event.target.value)}
              placeholder="https://blog.csdn.net/用户名"
            />
            <Button onClick={discover} disabled={busy} secondary>
              <Search size={15} /> 发现文章
            </Button>
          </div>
          {discovery && (
            <p className="inline-report" role="status">
              {discovery}
            </p>
          )}
          {articles.length > 0 && (
            <ul className="report-list">
              {articles.map((article) => (
                <li className="report-item" key={article.url} data-ok="true">
                  <strong>{article.title || article.url}</strong>
                  <button
                    className="text-link"
                    onClick={() =>
                      setLinks((current) =>
                        current ? current + "\n" + article.url : article.url,
                      )
                    }
                  >
                    加入导入列表
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="publish-field">
          <span>文章详情链接，每行一条</span>
          <textarea
            rows={5}
            value={links}
            onChange={(event) => setLinks(event.target.value)}
            placeholder="https://blog.csdn.net/用户名/article/details/123456"
          />
          <label className="publish-row">
            <input
              type="checkbox"
              checked={downloadImages}
              onChange={(event) => setDownloadImages(event.target.checked)}
            />
            下载 CSDN 图片到本地资源
          </label>
          <div className="publish-row">
            <Button onClick={importLinks} disabled={busy}>
              导入为本地草稿
            </Button>
          </div>
        </div>
      </div>
      <div className="publish-field">
        <span>
          已有文件（Markdown / 浏览器保存的完整 HTML，单文件最大 5 MB）
        </span>
        <div className="publish-row">
          <label className="file-picker">
            选择文件
            <input
              ref={files}
              type="file"
              accept=".md,.markdown,.html,.htm"
              multiple
              onChange={(event) => void importFiles(event.target.files)}
            />
          </label>
          <input
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder="导入 HTML 时必填的 CSDN 来源链接"
          />
        </div>
      </div>
      <div className="publish-field">
        <span>迁移报告</span>
        {reports.length ? (
          <ul className="report-list">
            {reports.map((entry, index) => (
              <li
                className="report-item"
                key={`${entry.name}-${index}`}
                data-ok={String(entry.ok)}
              >
                <strong>{entry.name}</strong>
                <p>{entry.message}</p>
                {entry.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p className="caption">迁移结果会逐条显示在这里。</p>
        )}
      </div>
      <p className="publish-note">
        主页发现不保证覆盖全部分页；登录限制或验证码可能导致抓取失败，工作台不会绕过平台限制。
      </p>
    </section>
  );
}
