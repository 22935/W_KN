import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  LoaderCircle,
  Maximize,
  RotateCw,
  Search,
  SquarePen,
  Languages,
  X,
} from "lucide-react";
import {
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { Asset } from "../types";
import { download, errorText } from "../api";
import type { OutlineEntry, PdfSelection } from "./types";

GlobalWorkerOptions.workerSrc = pdfWorker;

export default function PdfReader({
  asset,
  page,
  onPageChange,
  onReady,
  onSelection,
  notify,
}: {
  asset: Asset;
  page: number;
  onPageChange: (page: number) => void;
  onReady: (pages: number, outline: OutlineEntry[]) => void;
  onSelection: (
    selection: PdfSelection,
    action: "note" | "translation",
  ) => void;
  notify: (message: string) => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState("fit");
  const [rotation, setRotation] = useState(0);
  const [pageInput, setPageInput] = useState(String(page));
  const [width, setWidth] = useState(600);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [scanned, setScanned] = useState(0);
  const [matches, setMatches] = useState<{ page: number; text: string }[]>([]);
  const [selection, setSelection] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const renderTask = useRef<RenderTask | null>(null);
  const searchVersion = useRef(0);
  const callbacks = useRef({ onReady });
  callbacks.current = { onReady };

  useEffect(() => {
    setPageInput(String(page));
    setSelection("");
  }, [page]);
  useEffect(() => {
    const capture = () => {
      const selected = window.getSelection();
      if (
        selected?.rangeCount &&
        text.current?.contains(selected.getRangeAt(0).commonAncestorContainer)
      )
        setSelection(selected.toString().trim().slice(0, 30000));
    };
    document.addEventListener("selectionchange", capture);
    return () => document.removeEventListener("selectionchange", capture);
  }, []);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(200, Math.round(entry.contentRect.width))),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setPdf(null);
    setMatches([]);
    setActiveQuery("");
    setSelection("");
    setSearching(false);
    searchVersion.current++;
    const task = getDocument({
      url: "/api/v1/assets/" + asset.id + "/file",
      httpHeaders: {
        Authorization:
          "Bearer " + (sessionStorage.getItem("wkn-session") || ""),
      },
      withCredentials: true,
      cMapUrl: "/pdfjs/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/",
    });
    void task.promise
      .then(async (document) => {
        if (!alive) return;
        setPdf(document);
        setLoading(false);
        callbacks.current.onReady(document.numPages, []);
        try {
          const outline = await document.getOutline();
          const entries: OutlineEntry[] = [];
          const flatten = async (
            items: NonNullable<typeof outline>,
            depth: number,
          ) => {
            for (const item of items || []) {
              if (entries.length >= 500) return;
              let target: number | null = null;
              try {
                const destination =
                  typeof item.dest === "string"
                    ? await document.getDestination(item.dest)
                    : item.dest;
                if (destination)
                  target =
                    typeof destination[0] === "number"
                      ? destination[0] + 1
                      : (await document.getPageIndex(destination[0])) + 1;
              } catch {
                /* Some PDFs contain unsupported remote destinations. */
              }
              entries.push({
                id: String(entries.length),
                title: item.title,
                page: target,
                depth,
              });
              if (item.items?.length) await flatten(item.items, depth + 1);
            }
          };
          await flatten(outline || [], 0);
          if (alive) callbacks.current.onReady(document.numPages, entries);
        } catch {
          /* A missing outline never blocks reading. */
        }
      })
      .catch((cause) => {
        if (!alive) return;
        setLoading(false);
        setError(
          cause?.name === "PasswordException"
            ? "这份 PDF 已加密，请先在浏览器中打开并解锁。"
            : "PDF 无法读取：" + errorText(cause),
        );
      });
    return () => {
      alive = false;
      searchVersion.current++;
      renderTask.current?.cancel();
      void task.destroy().catch(() => {});
    };
  }, [asset.id]);

  useEffect(() => {
    if (!pdf || !canvas.current || !text.current) return;
    let cancelled = false;
    let current: RenderTask | null = null;
    let textLayer: TextLayer | null = null;
    const previous = renderTask.current;
    previous?.cancel();
    setRendering(true);
    void (async () => {
      if (previous) await previous.promise.catch(() => {});
      const pdfPage = await pdf.getPage(
        Math.max(1, Math.min(page, pdf.numPages)),
      );
      if (cancelled || !canvas.current || !text.current) return;
      const natural = pdfPage.getViewport({ scale: 1, rotation });
      const scale =
        zoom === "fit"
          ? Math.max(0.2, (width - 36) / natural.width)
          : Number(zoom);
      const view = pdfPage.getViewport({ scale, rotation });
      const element = canvas.current;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      element.width = Math.floor(view.width * ratio);
      element.height = Math.floor(view.height * ratio);
      element.style.width = view.width + "px";
      element.style.height = view.height + "px";
      const layer = text.current;
      layer.replaceChildren();
      layer.style.width = view.width + "px";
      layer.style.height = view.height + "px";
      layer.style.setProperty("--total-scale-factor", String(scale));
      current = pdfPage.render({
        canvas: element,
        viewport: view,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        background: "#ffffff",
      });
      renderTask.current = current;
      await current.promise;
      if (cancelled) return;
      textLayer = new TextLayer({
        textContentSource: await pdfPage.getTextContent(),
        container: layer,
        viewport: view,
      });
      await textLayer.render();
      if (activeQuery)
        for (const span of textLayer.textDivs)
          if (
            (span.textContent || "")
              .toLocaleLowerCase()
              .includes(activeQuery.toLocaleLowerCase())
          )
            span.dataset.match = "true";
      if (!cancelled) setRendering(false);
    })().catch((cause) => {
      if (!cancelled && cause?.name !== "RenderingCancelledException") {
        setRendering(false);
        setError("页面渲染失败：" + errorText(cause));
      }
    });
    return () => {
      cancelled = true;
      current?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, page, zoom, rotation, width, activeQuery]);

  const go = (value: number) => {
    if (!pdf) return;
    const target = Number.isFinite(value)
      ? Math.max(1, Math.min(pdf.numPages, Math.floor(value)))
      : page;
    onPageChange(target);
    setPageInput(String(target));
    viewport.current?.scrollTo({ top: 0 });
  };
  const search = async () => {
    if (!pdf || !query.trim()) return;
    const version = ++searchVersion.current;
    const term = query.trim().toLocaleLowerCase();
    setActiveQuery(query.trim());
    setSearching(true);
    setMatches([]);
    setScanned(0);
    const found: { page: number; text: string }[] = [];
    try {
      for (let number = 1; number <= pdf.numPages; number++) {
        if (version !== searchVersion.current) return;
        const content = await (await pdf.getPage(number)).getTextContent();
        const plain = content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ");
        const index = plain.toLocaleLowerCase().indexOf(term);
        if (index >= 0)
          found.push({
            page: number,
            text: plain.slice(
              Math.max(0, index - 45),
              index + term.length + 90,
            ),
          });
        if (version !== searchVersion.current) return;
        setScanned(number);
        setMatches([...found]);
        if (found.length >= 50) break;
        if (number % 10 === 0)
          await new Promise((resolve) => setTimeout(resolve, 0));
      }
    } catch (cause) {
      if (version === searchVersion.current)
        notify("检索未完成：" + errorText(cause));
    } finally {
      if (version === searchVersion.current) setSearching(false);
    }
  };
  const captureSelection = () => {
    const selected = window.getSelection();
    if (
      selected?.rangeCount &&
      text.current?.contains(selected.getRangeAt(0).commonAncestorContainer)
    )
      setSelection(selected.toString().trim().slice(0, 30000));
  };

  return (
    <div className="pdf-stage" ref={stage}>
      <div className="pdf-toolbar" role="toolbar" aria-label="PDF 阅读工具">
        <div className="pdf-page-controls">
          <button
            className="icon-button"
            aria-label="上一页"
            disabled={!pdf || page <= 1}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft size={19} />
          </button>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              go(Number(pageInput));
            }}
          >
            <input
              aria-label="PDF 页码"
              type="number"
              min={1}
              max={pdf?.numPages || 1}
              disabled={!pdf}
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value)}
              onBlur={() => go(Number(pageInput))}
            />
            <span>/ {pdf?.numPages || "—"}</span>
          </form>
          <button
            className="icon-button"
            aria-label="下一页"
            disabled={!pdf || page >= pdf.numPages}
            onClick={() => go(page + 1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
        <label className="pdf-zoom">
          <span className="sr-only">PDF 缩放</span>
          <select
            aria-label="PDF 缩放"
            disabled={!pdf}
            value={zoom}
            onChange={(event) => setZoom(event.target.value)}
          >
            <option value="fit">适合宽度</option>
            <option value="0.75">75%</option>
            <option value="1">100%</option>
            <option value="1.25">125%</option>
            <option value="1.5">150%</option>
            <option value="2">200%</option>
          </select>
        </label>
        <span className="pdf-toolbar-spacer" />
        <button
          className={"icon-button " + (findOpen ? "active" : "")}
          aria-label="查找 PDF 文字"
          aria-expanded={findOpen}
          disabled={!pdf}
          onClick={() => setFindOpen(!findOpen)}
        >
          <Search size={18} />
        </button>
        <button
          className="icon-button"
          aria-label="旋转页面"
          disabled={!pdf}
          onClick={() => setRotation((value) => (value + 90) % 360)}
        >
          <RotateCw size={18} />
        </button>
        <button
          className="icon-button pdf-original"
          aria-label="在浏览器中打开原文"
          title="在浏览器中阅读或打印原文"
          onClick={() =>
            window.open(
              "/api/v1/assets/" + asset.id + "/file",
              "_blank",
              "noopener",
            )
          }
        >
          <ExternalLink size={17} />
        </button>
        <button
          className="icon-button"
          aria-label="PDF 全屏阅读"
          onClick={() => {
            if (stage.current?.requestFullscreen)
              void stage.current
                .requestFullscreen()
                .catch(() =>
                  notify("当前浏览器无法进入全屏，请使用浏览器全屏。"),
                );
            else notify("当前浏览器不支持页面全屏。");
          }}
        >
          <Maximize size={18} />
        </button>
      </div>
      {findOpen && (
        <div className="pdf-find-panel">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void search();
            }}
          >
            <Search size={16} />
            <input
              autoFocus
              aria-label="查找 PDF 内容"
              placeholder="输入原文关键词"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              className="button secondary"
              disabled={!query.trim() || searching}
              type="submit"
            >
              查找
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="关闭 PDF 查找"
              onClick={() => {
                searchVersion.current++;
                setSearching(false);
                setFindOpen(false);
              }}
            >
              <X size={16} />
            </button>
          </form>
          {searching && (
            <p>
              正在检索 {scanned} / {pdf?.numPages} 页…{" "}
              <button
                onClick={() => {
                  searchVersion.current++;
                  setSearching(false);
                }}
              >
                取消
              </button>
            </p>
          )}
          {!searching && activeQuery && (
            <p>
              {matches.length
                ? "匹配 " +
                  matches.length +
                  " 页" +
                  (matches.length >= 50 ? "，最多显示前 50 页" : "")
                : "没有找到相关文字。扫描版 PDF 可能需要先进行 OCR。"}
            </p>
          )}
          {!!matches.length && (
            <div className="pdf-find-results">
              {matches.map((match) => (
                <button key={match.page} onClick={() => go(match.page)}>
                  <strong>第 {match.page} 页</strong>
                  <span>{match.text}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div
        className="pdf-viewport"
        ref={viewport}
        onMouseUp={captureSelection}
        onKeyUp={captureSelection}
      >
        {loading && (
          <div className="pdf-loading">
            <LoaderCircle className="spin" size={27} />
            <strong>正在打开论文原文</strong>
            <p>PDF 在本地处理，保留原始版式。</p>
          </div>
        )}
        {error && (
          <div className="pdf-error" role="alert">
            <FileError />
            <h3>暂时无法显示原文</h3>
            <p>{error}</p>
            <button
              className="button secondary"
              onClick={() =>
                void download(
                  "/v1/assets/" + asset.id + "/file?download=1",
                  asset.name,
                ).catch((cause) => notify(errorText(cause)))
              }
            >
              <Download size={16} />
              下载原文件
            </button>
          </div>
        )}
        {pdf && !error && (
          <div className="pdf-page-shell">
            <div className="pdf-page" data-page-number={page}>
              <canvas ref={canvas} aria-label={"PDF 第 " + page + " 页"} />
              <div ref={text} className="textLayer" />
              {rendering && (
                <div className="pdf-rendering" role="status">
                  <LoaderCircle className="spin" size={17} />
                  正在呈现第 {page} 页
                </div>
              )}
            </div>
            <span className="pdf-page-caption">
              {asset.name} · 第 {page} / {pdf.numPages} 页
            </span>
          </div>
        )}
      </div>
      {!!selection && (
        <div className="pdf-selection-bar">
          <span>已选择 {selection.length} 字</span>
          <button
            onClick={() =>
              onSelection({ text: selection, page, assetId: asset.id }, "note")
            }
          >
            <SquarePen size={15} />
            摘录为笔记
          </button>
          <button
            onClick={() =>
              onSelection(
                { text: selection, page, assetId: asset.id },
                "translation",
              )
            }
          >
            <Languages size={15} />
            准备翻译
          </button>
          <button
            className="icon-button"
            aria-label="清除选区"
            onClick={() => {
              setSelection("");
              window.getSelection()?.removeAllRanges();
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function FileError() {
  return <span className="pdf-error-mark">PDF</span>;
}
