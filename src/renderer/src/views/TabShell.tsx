import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import * as monaco from '../lib/monaco-core';
import type { TabMeta } from '../context/reducer';
import { useApp } from '../context/AppState';
import { addEditorShortcuts, isMonacoDark } from '../lib/monaco';
import { codeFontStack } from '../lib/appearance';
import { messageOf } from '../lib/errors';
import { shellActive, type ShellProgress } from '../../../shared/shell';
import Button from '../components/ui/Button';
import Banner from '../components/ui/Banner';
import { FRAME_CLASS } from '../components/ui/Input';

export default function TabShell({ tab, active }: { tab: TabMeta; active: boolean }) {
  const { state } = useApp();
  const [progress, setProgress] = useState<ShellProgress>({
    tabId: tab.id,
    state: 'idle',
    output: '',
    truncated: false,
    elapsedMs: 0
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const runRef = useRef<() => void>(() => {});
  const output = useRef<HTMLPreElement>(null);
  const [editorHeight, setEditorHeight] = useState(240);
  const [resizing, setResizing] = useState(false);
  const busy = submitting || shellActive(progress.state);
  async function run() {
    if (busy) return;
    setError(null);
    setSubmitting(true);
    try {
      await window.api.startShell(tab.id, editor.current?.getValue() ?? '');
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSubmitting(false);
    }
  }
  runRef.current = () => void run();

  function handleResizeMouseDown(event: ReactMouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = editorHeight;
    setResizing(true);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const next = startHeight + (moveEvent.clientY - startY);
      setEditorHeight(Math.min(600, Math.max(96, next)));
    };

    const handleMouseUp = () => {
      setResizing(false);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }
  useEffect(() => {
    let alive = true;
    let received = false;
    const unsubscribe = window.api.onShellProgress((next) => {
      if (next.tabId === tab.id && alive) {
        received = true;
        setProgress(next);
      }
    });
    async function snapshot() {
      try {
        const next = await window.api.shellSnapshot(tab.id);
        if (alive && !received) setProgress(next);
      } catch (err) {
        if (alive) setError(messageOf(err));
      }
    }
    void snapshot();
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [tab.id]);
  useEffect(() => {
    if (!container.current) return;
    const instance = monaco.editor.create(container.current, {
      value: `// Full Mongosh JavaScript. Use print() or printjson() for output.\nconst result = db.getCollection(${JSON.stringify(tab.collection)}).find({\n  \n}).limit(20).toArray();\nprintjson(result);\n`,
      language: 'mongodb',
      fontSize: state.settings.editorFontSize,
      fontFamily: codeFontStack(state.settings.codeFont),
      theme: isMonacoDark() ? 'dinodb-dark' : 'dinodb-light',
      minimap: { enabled: false },
      automaticLayout: true,
      scrollBeyondLastLine: false,
      tabSize: 2,
      wordWrap: 'on',
      ariaLabel: 'Mongosh script'
    });
    editor.current = instance;
    const action = instance.addAction({
      id: 'dinodb-run-shell',
      label: 'Run shell script',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => runRef.current()
    });
    const shortcuts = addEditorShortcuts(instance);
    return () => {
      action.dispose();
      shortcuts.dispose();
      instance.getModel()?.dispose();
      instance.dispose();
      editor.current = null;
    };
  }, [tab.id]);
  useEffect(() => {
    editor.current?.updateOptions({
      fontSize: state.settings.editorFontSize,
      fontFamily: codeFontStack(state.settings.codeFont),
      readOnly: busy
    });
  }, [state.settings.editorFontSize, state.settings.codeFont, busy]);
  useEffect(() => {
    if (active) editor.current?.layout();
  }, [active]);
  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [progress.output]);
  return (
    <div className={`h-full min-h-0 flex-col bg-bg ${active ? 'flex' : 'hidden'}`}>
      <div className="relative flex shrink-0 flex-col gap-2.5 border-b border-border px-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-ui font-medium text-label">{tab.title}</h2>
            <p
              className="truncate text-caption text-label-tertiary"
              title={`${tab.connectionName} / ${tab.database}`}
            >
              Mongosh · {tab.connectionName} · {tab.database}
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            pill
            disabled={busy}
            onClick={() => void run()}
            title="Run script (⌘⏎)"
            className="px-4"
          >
            Run script
          </Button>
          <Button
            variant="default"
            size="md"
            pill
            disabled={!shellActive(progress.state) || progress.state === 'cancelling'}
            onClick={() => {
              void window.api.cancelShell(tab.id).catch((err: unknown) => setError(messageOf(err)));
            }}
            className="px-4"
          >
            Stop
          </Button>
          <Button
            variant="default"
            size="md"
            pill
            onClick={() => window.dispatchEvent(new Event('open-database-tools'))}
            className="px-4"
          >
            Tools…
          </Button>
        </div>
        <div
          ref={container}
          style={{ height: editorHeight }}
          className={`w-full ${FRAME_CLASS}${resizing ? ' select-none' : ''}`}
        />
        <p className="text-caption text-label-tertiary">
          Each run starts a fresh shell. Scripts run locally with your permissions. Use print() or
          printjson() for output. ⌘/Ctrl+Enter runs the script.
        </p>
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize script editor"
          onMouseDown={handleResizeMouseDown}
          className="absolute inset-x-0 bottom-0 z-10 h-1 cursor-row-resize hover:bg-accent/40"
        />
      </div>
      {error || progress.error ? <Banner>{error ?? progress.error}</Banner> : null}
      <div
        className="flex items-center justify-between border-b border-border px-3 py-1.5 text-xs text-label-secondary"
        role="status"
      >
        <span>
          {progress.state} · {(progress.elapsedMs / 1000).toFixed(1)}s
          {progress.exitCode !== undefined ? ` · exit ${progress.exitCode}` : ''}
        </span>
        <span>
          {progress.truncated ? 'Earlier output truncated · ' : ''}Timeout:{' '}
          {state.settings.maxTimeMs / 1000}s
        </span>
      </div>
      <pre
        ref={output}
        aria-label="Mongosh console output"
        tabIndex={0}
        className="min-h-[120px] flex-1 select-text overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs text-label"
      >
        {progress.output || 'Console output will appear here.'}
      </pre>
    </div>
  );
}
