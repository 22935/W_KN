import { useEffect, useRef } from 'react';
import { Crepe } from '@milkdown/crepe';
import '@milkdown/crepe/theme/frame.css';

export type VisualHandle = { getMarkdown(): string; setMarkdown(markdown: string): void };

// Crepe 7.25.0 契约实现（任务 3 步骤 2 核实的 API）：
// - 构造配置 { root, defaultValue, preserveSource }；commonmark/gfm 预设与
//   Latex/Table/CodeMirror 等特性默认启用（TopBar/AI 默认关闭）。
// - create() 在编辑器视图就绪后 resolve；destroy() 返回 Promise。
// - getMarkdown() 同步；setMarkdown() 在创建后执行差异宏（同步生效），
//   创建期间排队到视图就绪，IME 组合期间等待组合结束。
// - preserveSource 由 ?preserve=1 查询参数控制：M0 需要分别度量
//   默认规范化序列化与源文本保留两种配置（任务 4 两遍运行）。
export function VisualEditor({
  initial,
  onReady,
}: {
  initial: string;
  onReady: (handle: VisualHandle) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const crepe = new Crepe({
      root: host.current!,
      defaultValue: initial,
      preserveSource: new URLSearchParams(window.location.search).get('preserve') === '1',
    });
    let disposed = false;
    crepe
      .create()
      .then(() => {
        if (disposed) return;
        onReady({
          getMarkdown: () => crepe.getMarkdown(),
          setMarkdown: (markdown) => {
            crepe.setMarkdown(markdown);
          },
        });
      })
      .catch((error) => {
        if (!disposed) console.error('[M0 VisualEditor] crepe create failed', error);
      });
    return () => {
      disposed = true;
      crepe.destroy().catch(() => {});
    };
    // initial 只在挂载时读取：模式切换通过条件渲染重挂载传入新值。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={host} className="visual-editor" />;
}