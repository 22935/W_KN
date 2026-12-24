import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  ExternalLink,
  Highlighter,
  LoaderCircle,
  Maximize,
  MousePointer2,
  Pencil,
  RotateCw,
  Search,
  Square,
  SquarePen,
  Languages,
  Trash2,
  Type,
  Undo2,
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
import type {
  PaperAnnotation,
  PaperAnnotationColor,
  PaperAnnotationKind,
} from "@yanshan/content";
import type { Asset } from "../types";
import { download, errorText } from "../api";
import {
  ANNOTATION_COLORS,
  appendStrokePoint,
  arrowHeadPoints,
  arrowLineEnd,
  clampPoint,
  isValidDraft,
  pathFromPoints,
  polylineLength,
  rotatePoint,
  rotatedPageSize,
  roundPoint,
  toSvgPoints,
  unrotatePoint,
} from "../lib/pdf-annotation.mjs";
import type { AnnotationDraft, InkTool, OutlineEntry, PdfSelection } from "./types";

GlobalWorkerOptions.workerSrc = pdfWorker;

const INK_TOOLS: [InkTool, string, typeof Pencil][] = [
  ["select", "选择", MousePointer2],
  ["pen", "画笔", Pencil],
  ["highlight", "高亮", Highlighter],
  ["rect", "框选", Square],
  ["arrow", "箭头", ArrowUpRight],
  ["text", "文字", Type],
];

const INK_COLORS: [PaperAnnotationColor, string][] = [
  ["yellow", "黄色"],
  ["green", "绿色"],
  ["red", "红色"],
  ["blue", "蓝色"],
];

const INK_WEIGHTS = { thin: 0.0025, medium: 0.005, thick: 0.009 };
type InkWeight = keyof typeof INK_WEIGHTS;

function strokeWidthFor(tool: InkTool, weight: InkWeight) {
  const base = INK_WEIGHTS[weight];
  // 高亮需要覆盖文字，线宽是画笔的三倍，同时不超过契约上限。
  return tool === "highlight"
    ? Math.min(0.03, Math.max(0.001, base * 3))
    : base;
}

export default function PdfReader({
  asset,
  page,
  annotations,
  onAddAnnotation,
  onDeleteAnnotation,
  onEditAnnotation,
  onPageChange,
  onReady,
  onSelection,
  notify,
}: {
  asset: Asset;
  page: number;
  annotations: PaperAnnotation[];
  onAddAnnotation: (draft: AnnotationDraft) => void;
  onDeleteAnnotation: (id: string) => void;
  onEditAnnotation: (id: string, text: string) => void;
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
  const [tool, setTool] = useState<InkTool>("select");
  const [inkColor, setInkColor] = useState<PaperAnnotationColor>("yellow");
  const [inkWeight, setInkWeight] = useState<InkWeight>("medium");
  const [draft, setDraft] = useState<[number, number][] | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [textDraft, setTextDraft] = useState<{
    point: [number, number];
    value: string;
    id?: string;
    x: number;
    y: number;
  } | null>(null);
  const [pageBox, setPageBox] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [viewSize, setViewSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const stage = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const draftRef = useRef<[number, number][] | null>(null);
  const renderTask = useRef<RenderTask | null>(null);
  const searchVersion = useRef(0);
  const callbacks = useRef({ onReady });
  callbacks.current = { onReady };
  const pageAnnotations = annotations.filter(
    (item) => item.assetId === asset.id && item.page === page,
  );
  const drawing = tool !== "select";

  useEffect(() => {
    setPageInput(String(page));
    setSelection("");
    setSelectedId("");
    setTextDraft(null);
    draftRef.current = null;
    setDraft(null);
  }, [page]);
  useEffect(() => {
    setTextDraft(null);
    draftRef.current = null;
    setDraft(null);
  }, [rotation]);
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
      const base = pdfPage.getViewport({ scale: 1, rotation: 0 });
      setPageBox((current) =>
        current && current.width === base.width && current.height === base.height
          ? current
          : { width: base.width, height: base.height },
      );
      setViewSize((current) =>
        current &&
        current.width === view.width &&
        current.height === view.height
          ? current
          : { width: view.width, height: view.height },
      );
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

  const selectTool = (next: InkTool) => {
    setTool(next);
    setSelectedId("");
    setTextDraft(null);
    draftRef.current = null;
    setDraft(null);
    if (next !== "select") {
      // 进入绘制后收起文字选区工具条，避免与画笔手势冲突。
      window.getSelection()?.removeAllRanges();
      setSelection("");
    }
  };
  const eventPoint = (
    event: ReactPointerEvent<SVGSVGElement>,
  ): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect();
    const a = rect.width ? (event.clientX - rect.left) / rect.width : 0;
    const b = rect.height ? (event.clientY - rect.top) / rect.height : 0;
    return clampPoint(unrotatePoint(clampPoint([a, b]), rotation));
  };
  const pagePixel = (point: [number, number]) => {
    const size = viewSize || { width: 400, height: 520 };
    const [a, b] = rotatePoint(point, rotation);
    return { x: a * size.width, y: b * size.height };
  };
  const editorPosition = (point: [number, number]) => {
    const pixel = pagePixel(point);
    const size = viewSize || { width: 400, height: 520 };
    return {
      x: Math.max(4, Math.min(size.width - 232, pixel.x)),
      y: Math.max(4, Math.min(size.height - 46, pixel.y)),
    };
  };
  const openTextEditor = (
    point: [number, number],
    value: string,
    id?: string,
  ) => {
    setTextDraft({ point, value, id, ...editorPosition(point) });
  };
  const commitTextDraft = () => {
    if (!textDraft) return;
    const value = textDraft.value.trim();
    if (!value) {
      setTextDraft(null);
      return;
    }
    if (textDraft.id) onEditAnnotation(textDraft.id, value);
    else
      onAddAnnotation({
        assetId: asset.id,
        page,
        kind: "text",
        color: inkColor,
        strokeWidth: strokeWidthFor("text", inkWeight),
        points: [roundPoint(textDraft.point)],
        text: value,
      });
    setTextDraft(null);
  };
  const onInkPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drawing || !viewSize) return;
    event.preventDefault();
    const point = eventPoint(event);
    if (tool === "text") {
      openTextEditor(point, "");
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    draftRef.current = [point, point];
    setDraft([point, point]);
  };
  const onInkPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const points = draftRef.current;
    if (!drawing || !points) return;
    event.preventDefault();
    const point = eventPoint(event);
    if (tool === "pen" || tool === "highlight") {
      const next = appendStrokePoint(points, point);
      if (next === points) return;
      draftRef.current = next;
      setDraft(next);
    } else {
      const next: [number, number][] = [points[0], point];
      draftRef.current = next;
      setDraft(next);
    }
  };
  const finishDraft = (event: ReactPointerEvent<SVGSVGElement>) => {
    const points = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (!points || tool === "select" || tool === "text") return;
    const cleaned = points.filter(
      (point, index) =>
        index === 0 ||
        Math.hypot(
          point[0] - points[index - 1][0],
          point[1] - points[index - 1][1],
        ) > 1e-6,
    );
    if (!isValidDraft(tool, cleaned)) return;
    onAddAnnotation({
      assetId: asset.id,
      page,
      kind: tool,
      color: inkColor,
      strokeWidth: strokeWidthFor(tool, inkWeight),
      points: cleaned.map((point) => roundPoint(point)),
      text: "",
    });
  };
  const cancelDraft = () => {
    draftRef.current = null;
    setDraft(null);
  };
  const undoLast = () => {
    // 批注按创建顺序追加，最后一个就是本页最近一笔。
    const last = pageAnnotations[pageAnnotations.length - 1];
    if (!last) return;
    onDeleteAnnotation(last.id);
    if (selectedId === last.id) setSelectedId("");
  };
  const clearPage = () => {
    if (!pageAnnotations.length) return;
    if (
      !confirm(
        "清空第 " + page + " 页的手绘批注？其他页面的批注与笔记不受影响。",
      )
    )
      return;
    for (const item of pageAnnotations) onDeleteAnnotation(item.id);
    setSelectedId("");
    setTextDraft(null);
  };
  const inkShape = (
    kind: PaperAnnotationKind,
    svgPoints: [number, number][],
    color: string,
    stroke: number,
    preview = false,
  ) => {
    const alpha = preview ? 0.7 : 1;
    if (kind === "rect" && svgPoints.length >= 2) {
      const from = svgPoints[0];
      const to = svgPoints[svgPoints.length - 1];
      return (
        <rect
          x={Math.min(from[0], to[0])}
          y={Math.min(from[1], to[1])}
          width={Math.abs(to[0] - from[0])}
          height={Math.abs(to[1] - from[1])}
          rx={stroke}
          fill={color}
          fillOpacity={preview ? 0.05 : 0.08}
          stroke={color}
          strokeWidth={stroke}
          strokeOpacity={alpha}
        />
      );
    }
    if (kind === "arrow" && svgPoints.length >= 2) {
      const from = svgPoints[0];
      const to = svgPoints[svgPoints.length - 1];
      const head = Math.max(stroke * 3.6, 8);
      const end = arrowLineEnd(from, to, head);
      const corners = arrowHeadPoints(from, to, head);
      return (
        <>
          <path
            d={pathFromPoints([from, end])}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeOpacity={alpha}
          />
          {corners.length > 0 && (
            <polygon
              points={corners.map(([x, y]) => x + "," + y).join(" ")}
              fill={color}
              fillOpacity={alpha}
            />
          )}
        </>
      );
    }
    if ((kind === "pen" || kind === "highlight") && svgPoints.length >= 2)
      return (
        <path
          d={pathFromPoints(svgPoints)}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={
            kind === "highlight" ? (preview ? 0.3 : 0.42) : preview ? 0.7 : 0.92
          }
          style={kind === "highlight" ? { mixBlendMode: "multiply" } : undefined}
        />
      );
    return null;
  };
  const renderAnnotation = (annotation: PaperAnnotation) => {
    if (!pageBox) return null;
    const color =
      ANNOTATION_COLORS[annotation.color] || ANNOTATION_COLORS.yellow;
    const stroke = Math.max(0.6, annotation.strokeWidth * pageBox.width);
    const svgPoints = toSvgPoints(
      annotation.points,
      rotation,
      pageBox.width,
      pageBox.height,
    );
    let shape = inkShape(annotation.kind, svgPoints, color, stroke);
    if (annotation.kind === "text" && svgPoints.length === 1) {
      const fontSize = Math.max(8, annotation.strokeWidth * pageBox.width * 3.6);
      const [x, y] = svgPoints[0];
      shape = (
        <text
          x={x}
          y={y}
          fontSize={fontSize}
          fill={color}
          stroke="#ffffff"
          strokeWidth={fontSize * 0.24}
          paintOrder="stroke"
          strokeLinejoin="round"
          dominantBaseline="hanging"
          style={{ fontWeight: 600 }}
        >
          {(annotation.text || "").replace(/\s+/g, " ").slice(0, 300)}
        </text>
      );
    }
    if (!shape) return null;
    const selected = selectedId === annotation.id;
    return (
      <g
        key={annotation.id}
        data-annotation-id={annotation.id}
        data-kind={annotation.kind}
        data-color={annotation.color}
        className={"pdf-annotation" + (selected ? " is-selected" : "")}
        onClick={tool === "select" ? () => setSelectedId(annotation.id) : undefined}
        onDoubleClick={
          tool === "select" && annotation.kind === "text"
            ? () =>
                openTextEditor(
                  annotation.points[0],
                  annotation.text,
                  annotation.id,
                )
            : undefined
        }
      >
        {shape}
      </g>
    );
  };
  const renderDraft = () => {
    if (!draft || !pageBox || !drawing || tool === "text") return null;
    const color = ANNOTATION_COLORS[inkColor];
    const stroke = Math.max(0.6, strokeWidthFor(tool, inkWeight) * pageBox.width);
    const svgPoints = toSvgPoints(
      draft,
      rotation,
      pageBox.width,
      pageBox.height,
    );
    return inkShape(tool, svgPoints, color, stroke, true);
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
      <div
        className="pdf-ink-toolbar"
        role="toolbar"
        aria-label="PDF 绘制批注工具"
      >
        <div className="pdf-ink-tools" role="group" aria-label="批注工具">
          {INK_TOOLS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className={"icon-button" + (tool === id ? " active" : "")}
              aria-label={label}
              aria-pressed={tool === id}
              title={label}
              disabled={!pdf}
              onClick={() => selectTool(id)}
            >
              <Icon size={17} />
            </button>
          ))}
        </div>
        <div className="pdf-ink-colors" role="group" aria-label="批注颜色">
          {INK_COLORS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={"pdf-ink-color" + (inkColor === id ? " active" : "")}
              style={{ "--ink-color": ANNOTATION_COLORS[id] } as CSSProperties}
              aria-label={label + "批注"}
              aria-pressed={inkColor === id}
              title={label}
              disabled={!pdf}
              onClick={() => setInkColor(id)}
            />
          ))}
        </div>
        <label className="pdf-ink-weight">
          <span className="sr-only">批注粗细</span>
          <select
            aria-label="批注粗细"
            disabled={!pdf}
            value={inkWeight}
            onChange={(event) =>
              setInkWeight(event.target.value as InkWeight)
            }
          >
            <option value="thin">细</option>
            <option value="medium">中</option>
            <option value="thick">粗</option>
          </select>
        </label>
        <span className="pdf-ink-hint" aria-hidden="true">
          {tool === "select"
            ? "点选批注可删除，双击文字可修改"
            : tool === "text"
              ? "点击页面放置文字批注"
              : "在页面上拖动绘制，松手自动保存"}
        </span>
        <span className="pdf-toolbar-spacer" />
        <button
          type="button"
          className="icon-button"
          aria-label="撤销上一笔"
          title="撤销本页最近一笔"
          disabled={!pageAnnotations.length}
          onClick={undoLast}
        >
          <Undo2 size={17} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="删除所选批注"
          title="删除所选批注"
          disabled={!selectedId}
          onClick={() => {
            if (!selectedId) return;
            onDeleteAnnotation(selectedId);
            setSelectedId("");
          }}
        >
          <Trash2 size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="清空本页批注"
          title="清空本页批注"
          disabled={!pageAnnotations.length}
          onClick={clearPage}
        >
          <Eraser size={17} />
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
            <div
              className={"pdf-page" + (drawing ? " is-inking" : "")}
              data-page-number={page}
            >
              <canvas ref={canvas} aria-label={"PDF 第 " + page + " 页"} />
              <div ref={text} className="textLayer" />
              {viewSize && pageBox && (
                <svg
                  className={
                    "pdf-ink-layer" + (drawing ? " is-drawing" : "")
                  }
                  data-tool={tool}
                  width={viewSize.width}
                  height={viewSize.height}
                  viewBox={
                    "0 0 " +
                    rotatedPageSize(
                      pageBox.width,
                      pageBox.height,
                      rotation,
                    ).width +
                    " " +
                    rotatedPageSize(
                      pageBox.width,
                      pageBox.height,
                      rotation,
                    ).height
                  }
                  style={{ width: viewSize.width, height: viewSize.height }}
                  aria-label="PDF 批注图层"
                  onPointerDown={onInkPointerDown}
                  onPointerMove={onInkPointerMove}
                  onPointerUp={finishDraft}
                  onPointerCancel={cancelDraft}
                >
                  {pageAnnotations.map(renderAnnotation)}
                  {renderDraft()}
                </svg>
              )}
              {textDraft && (
                <div
                  className="pdf-ink-text-editor"
                  style={{ left: textDraft.x, top: textDraft.y }}
                >
                  <input
                    autoFocus
                    aria-label="批注文字"
                    placeholder="输入批注文字…"
                    maxLength={2000}
                    value={textDraft.value}
                    onChange={(event) =>
                      setTextDraft({ ...textDraft, value: event.target.value })
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        commitTextDraft();
                      }
                      if (event.key === "Escape") {
                        event.preventDefault();
                        setTextDraft(null);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="button"
                    onClick={commitTextDraft}
                  >
                    保存批注文字
                  </button>
                </div>
              )}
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
