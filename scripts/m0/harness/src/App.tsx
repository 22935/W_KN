import { useCallback, useEffect, useRef, useState } from 'react';
import { VisualEditor } from './VisualEditor';
import { SourceEditor } from './SourceEditor';

export type EngineMode = 'visual' | 'source';

export function App() {
  const [mode, setMode] = useState<EngineMode>('visual');
  const [text, setText] = useState('');
  const [engineReady, setEngineReady] = useState(false);
  const visualHandle = useRef<{ getMarkdown(): string; setMarkdown(markdown: string): void } | null>(null);

  const changeMode = useCallback(
    (next: EngineMode) => {
      if (next === mode) return;
      // 门槛 5：切换引擎前提交当前引擎事务，内容随 state 进入新引擎。
      if (mode === 'visual') setText(visualHandle.current?.getMarkdown() ?? text);
      setEngineReady(false);
      setMode(next);
    },
    [mode, text],
  );

  const setMarkdown = useCallback(
    (markdown: string) => {
      setText(markdown);
      if (mode === 'visual' && visualHandle.current) {
        visualHandle.current.setMarkdown(markdown);
        setEngineReady(true);
      }
      // source 模式下值经外部变更效应写入编辑器，onReady 报告就绪。
    },
    [mode],
  );

  const getMarkdown = useCallback(
    () => (mode === 'visual' ? (visualHandle.current?.getMarkdown() ?? text) : text),
    [mode, text],
  );

  useEffect(() => {
    window.__m0 = { ready: engineReady, mode, setMode: changeMode, setMarkdown, getMarkdown };
    return () => {
      delete window.__m0;
    };
  }, [engineReady, mode, changeMode, setMarkdown, getMarkdown]);

  return (
    <main>
      <nav>
        <button data-testid="mode-visual" aria-pressed={mode === 'visual'} onClick={() => changeMode('visual')}>
          可视化
        </button>
        <button data-testid="mode-source" aria-pressed={mode === 'source'} onClick={() => changeMode('source')}>
          源码
        </button>
        <span data-testid="ready">{engineReady ? 'ready' : 'loading'}</span>
      </nav>
      {mode === 'visual' ? (
        <VisualEditor
          initial={text}
          onReady={(handle) => {
            visualHandle.current = handle;
            setEngineReady(true);
          }}
        />
      ) : (
        <SourceEditor value={text} onChange={setText} onReady={() => setEngineReady(true)} />
      )}
    </main>
  );
}