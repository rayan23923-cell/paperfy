import { useMemo, useRef, useState } from 'react';
import { useT } from '../lib/i18nContext';
import type { DocMeta, Lang } from '../lib/types';
import { Icon } from './Icon';

interface Props {
  docs: DocMeta[];
  lang: Lang;
  onImport: (f: File) => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onSettings: () => void;
}

export const ACCEPT = 'application/pdf,.pdf,image/*,text/plain,.txt,.md';

function progressOf(d: DocMeta) {
  if (d.pageCount <= 1) return d.position.para > 0 ? 50 : 0;
  return Math.round((d.position.page / (d.pageCount - 1)) * 100);
}

export function Library({ docs, lang, onImport, onOpen, onDelete, onSettings }: Props) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [drag, setDrag] = useState(false);

  const shown = useMemo(() => {
    const list = docs.filter((d) => d.name.toLowerCase().includes(q.trim().toLowerCase()));
    return sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name, lang)) : list;
  }, [docs, q, sort, lang]);

  const recent = docs[0];
  const fmtDate = new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en', { dateStyle: 'medium' });
  const fmtNum = new Intl.NumberFormat(lang === 'ar' ? 'ar' : 'en');

  return (
    <div
      className="library"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f) onImport(f);
      }}
    >
      <header className="topbar">
        <div className="brand">
          <img src="./icon.svg" alt="" width={34} height={34} />
          <div>
            <h1>{t('appName')}</h1>
            <p className="muted small">{t('tagline')}</p>
          </div>
        </div>
        <button className="icon-btn" onClick={onSettings} aria-label={t('settings')}>
          <Icon name="settings" />
        </button>
      </header>

      <main className="container">
        <button className={'dropzone' + (drag ? ' drag' : '')} onClick={() => input.current?.click()}>
          <span className="dz-icon">
            <Icon name="plus" size={28} />
          </span>
          <strong>{drag ? t('dropHere') : t('import')}</strong>
          <span className="muted small">{t('importHint')}</span>
          <span className="chips">
            <span className="chip"><Icon name="file" size={14} /> PDF</span>
            <span className="chip"><Icon name="scan" size={14} /> OCR</span>
            <span className="chip"><Icon name="headphones" size={14} /> {t('listen')}</span>
          </span>
        </button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          hidden
          data-testid="file-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImport(f);
            e.target.value = '';
          }}
        />

        {recent && recent.openedAt > recent.addedAt && (
          <button className="continue" onClick={() => onOpen(recent.id)}>
            <span className="muted small">{t('continueReading')}</span>
            <strong>{recent.name}</strong>
            <span className="bar">
              <span style={{ inlineSize: progressOf(recent) + '%' }} />
            </span>
          </button>
        )}

        <div className="lib-head">
          <h2>{t('library')}</h2>
          {docs.length > 1 && (
            <div className="segmented small">
              <button className={sort === 'recent' ? 'on' : ''} onClick={() => setSort('recent')}>
                {t('sortRecent')}
              </button>
              <button className={sort === 'name' ? 'on' : ''} onClick={() => setSort('name')}>
                {t('sortName')}
              </button>
            </div>
          )}
        </div>

        {docs.length > 3 && (
          <div className="search">
            <Icon name="search" size={18} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchLibrary')} />
          </div>
        )}

        {docs.length === 0 ? (
          <p className="empty muted">{t('emptyLibrary')}</p>
        ) : (
          <ul className="doc-list">
            {shown.map((d) => (
              <li key={d.id}>
                <button className="doc" onClick={() => onOpen(d.id)}>
                  <span className={'doc-thumb ' + d.kind}>{d.kind === 'pdf' ? 'PDF' : d.kind === 'image' ? 'IMG' : 'TXT'}</span>
                  <span className="doc-info">
                    <strong dir="auto">{d.name}</strong>
                    <span className="muted small">
                      {fmtNum.format(d.pageCount)} {t('pages')} · {fmtNum.format(d.wordCount)} {t('words')} ·{' '}
                      {fmtNum.format(Math.max(1, Math.round(d.wordCount / 200)))} {t('minRead')}
                    </span>
                    <span className="muted small">
                      {fmtDate.format(d.addedAt)}
                      {d.ocrPages.length > 0 && <span className="badge">{t('ocrBadge')}</span>}
                    </span>
                    <span className="bar">
                      <span style={{ inlineSize: progressOf(d) + '%' }} />
                    </span>
                  </span>
                </button>
                <button
                  className="icon-btn danger"
                  aria-label={t('delete')}
                  onClick={() => {
                    if (confirm(t('confirmDelete'))) onDelete(d.id);
                  }}
                >
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
