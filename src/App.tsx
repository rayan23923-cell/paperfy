import { useCallback, useEffect, useRef, useState } from 'react';
import { Library } from './components/Library';
import { Reader } from './components/Reader';
import { SettingsSheet } from './components/SettingsSheet';
import { deleteDoc, listDocs, loadPages, loadSource, saveDoc, upsertMeta } from './lib/db';
import { extractImage, extractPdf, extractText, type ExtractResult, type Progress } from './lib/extract';
import { dicts } from './lib/i18n';
import { LangContext } from './lib/i18nContext';
import { useVoices, type Pos } from './lib/speech';
import { uid, useSettings } from './lib/store';
import { countWords } from './lib/text';
import type { DocMeta, DocPages } from './lib/types';

type Busy = { name: string; progress: Progress | null; abort: AbortController };

function kindOf(f: File): DocMeta['kind'] | null {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return 'pdf';
  if (f.type.startsWith('image/')) return 'image';
  if (f.type.startsWith('text/') || /\.(txt|md)$/i.test(f.name)) return 'text';
  return null;
}

export default function App() {
  const [settings, update] = useSettings();
  const t = dicts[settings.lang];
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [open, setOpen] = useState<{ meta: DocMeta; pages: DocPages } | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const voices = useVoices();
  const toastTimer = useRef(0);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 2200);
  }, []);

  const refresh = useCallback(() => listDocs().then(setDocs), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    document.documentElement.lang = settings.lang;
    document.documentElement.dir = settings.lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = settings.theme;
    document.title = `${t.appName} · ${t.tagline}`;
  }, [settings.lang, settings.theme, t]);

  const run = async (name: string, kind: DocMeta['kind'], blob: Blob, forceOcr = false): Promise<ExtractResult | null> => {
    const abort = new AbortController();
    setBusy({ name, progress: null, abort });
    const opts = {
      ocrLangs: settings.ocrLangs,
      autoOcr: settings.autoOcr,
      forceOcr,
      signal: abort.signal,
      onProgress: (progress: Progress) => setBusy((b) => (b ? { ...b, progress } : b)),
    };
    const aborted = new Promise<never>((_, reject) =>
      abort.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    );
    try {
      const work =
        kind === 'pdf' ? blob.arrayBuffer().then((b) => extractPdf(b, opts)) : kind === 'image' ? extractImage(blob, opts) : extractText(blob);
      return await Promise.race([work, aborted]);
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') return null;
      console.error(e);
      toast(err.name === 'PasswordException' ? t.protectedPdf : t.failed);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (file: File) => {
    const kind = kindOf(file);
    if (!kind) return toast(t.unsupported);
    const res = await run(file.name, kind, file);
    if (!res) return;
    const now = Date.now();
    const meta: DocMeta = {
      id: uid(),
      name: file.name,
      kind,
      size: file.size,
      addedAt: now,
      openedAt: now,
      pageCount: res.pages.length,
      wordCount: countWords(res.pages),
      ocrPages: res.ocrPages,
      position: { page: 0, para: 0 },
    };
    await saveDoc(meta, res.pages, kind === 'text' ? undefined : file);
    await refresh();
    setOpen({ meta, pages: res.pages });
  };

  const openDoc = async (id: string) => {
    const meta = docs.find((d) => d.id === id);
    const pages = await loadPages(id);
    if (!meta || !pages) return toast(t.failed);
    const m = { ...meta, openedAt: Date.now() };
    await upsertMeta(m);
    setOpen({ meta: m, pages });
  };

  const reOcr = async () => {
    if (!open) return;
    const src = await loadSource(open.meta.id);
    if (!src) return toast(t.failed);
    const res = await run(open.meta.name, open.meta.kind, src, true);
    if (!res) return;
    const meta = { ...open.meta, pageCount: res.pages.length, wordCount: countWords(res.pages), ocrPages: res.ocrPages, position: { page: 0, para: 0 } };
    await saveDoc(meta, res.pages);
    setOpen(null);
    // Remount the reader with the new text.
    setTimeout(() => setOpen({ meta, pages: res.pages }), 0);
    refresh();
  };

  const posRef = useRef<DocMeta | null>(null);
  posRef.current = open?.meta ?? null;
  const savePosition = useCallback((position: Pos) => {
    const m = posRef.current;
    if (!m || (m.position.page === position.page && m.position.para === position.para)) return;
    m.position = position;
    upsertMeta({ ...m });
  }, []);

  const progressText = () => {
    const p = busy?.progress;
    if (!p) return t.reading;
    if (p.stage === 'loadingOcr') return t.loadingOcr;
    if (p.stage === 'ocr') return `${t.ocrRunning} ${p.done + 1} ${t.of} ${p.total}`;
    return `${t.reading} ${p.done} ${t.of} ${p.total}`;
  };
  const pct = busy?.progress ? Math.round((busy.progress.done / Math.max(1, busy.progress.total)) * 100) : 0;

  return (
    <LangContext.Provider value={settings.lang}>
      {open ? (
        <Reader
          key={open.meta.id}
          meta={open.meta}
          pages={open.pages}
          settings={settings}
          update={update}
          onBack={() => {
            setOpen(null);
            refresh();
          }}
          onPosition={savePosition}
          onReOcr={open.meta.kind === 'text' ? undefined : reOcr}
          toast={toast}
        />
      ) : (
        <Library
          docs={docs}
          lang={settings.lang}
          onImport={importFile}
          onOpen={openDoc}
          onDelete={async (id) => {
            await deleteDoc(id);
            refresh();
          }}
          onSettings={() => setShowSettings(true)}
        />
      )}

      {showSettings && !open && <SettingsSheet settings={settings} update={update} voices={voices} onClose={() => setShowSettings(false)} />}

      {busy && (
        <div className="overlay" role="status" aria-live="polite">
          <div className="progress-card">
            <div className="spinner" />
            <strong dir="auto">{busy.name}</strong>
            <span className="muted small">{progressText()}</span>
            <span className="bar">
              <span style={{ inlineSize: pct + '%' }} />
            </span>
            <button className="secondary" onClick={() => busy.abort.abort()}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </LangContext.Provider>
  );
}
