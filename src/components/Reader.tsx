import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../lib/i18nContext';
import { useSpeech, type Pos } from '../lib/speech';
import { docToText, isRtl } from '../lib/text';
import type { DocMeta, DocPages, Settings } from '../lib/types';
import { Icon } from './Icon';
import { SettingsSheet } from './SettingsSheet';

interface Props {
  meta: DocMeta;
  pages: DocPages;
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  onBack: () => void;
  onPosition: (p: Pos) => void;
  onReOcr?: () => void;
  toast: (msg: string) => void;
}

const pid = (p: Pos) => `p-${p.page}-${p.para}`;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function Reader({ meta, pages, settings, update, onBack, onPosition, onReOcr, toast }: Props) {
  const t = useT();
  const [showSettings, setShowSettings] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [pageMarks, setPageMarks] = useState(true);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [selected, setSelected] = useState<Pos | null>(null);
  const [visiblePage, setVisiblePage] = useState(meta.position.page);
  const scroller = useRef<HTMLDivElement>(null);
  const rtl = useMemo(() => isRtl(pages.flat().join(' ')), [pages]);

  const scrollTo = useCallback((p: Pos, smooth = true) => {
    const el = document.getElementById(pid(p)) ?? document.getElementById(`page-${p.page}`);
    el?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const speech = useSpeech(pages, settings.rate, settings.voiceURI, (p) => {
    scrollTo(p);
    onPosition(p);
  });

  // Restore the reading position once.
  useEffect(() => {
    if (meta.position.page || meta.position.para) scrollTo(meta.position, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track the paragraph nearest the top of the screen as the reading position.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    let timer = 0;
    const obs = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (!top) return;
        const [, page, para] = (top.target as HTMLElement).id.split('-').map(Number);
        setVisiblePage(page);
        clearTimeout(timer);
        timer = window.setTimeout(() => onPosition({ page, para: para || 0 }), 600);
      },
      { root, rootMargin: '0px 0px -70% 0px' }
    );
    root.querySelectorAll('.para, .page-empty').forEach((el) => obs.observe(el));
    return () => {
      obs.disconnect();
      clearTimeout(timer);
    };
  }, [pages, onPosition]);

  // Search: list of matches and each paragraph's first match index.
  const { total, offsets } = useMemo(() => {
    const offsets = new Map<string, number>();
    const q = query.trim();
    if (q.length < 2) return { total: 0, offsets };
    const re = new RegExp(escapeRe(q), 'gi');
    let n = 0;
    pages.forEach((pg, pi) =>
      pg.forEach((para, ri) => {
        const c = para.match(re)?.length ?? 0;
        if (c) {
          offsets.set(`${pi}-${ri}`, n);
          n += c;
        }
      })
    );
    return { total: n, offsets };
  }, [pages, query]);

  useEffect(() => setHit(0), [query]);
  useEffect(() => {
    if (!total) return;
    document.querySelector(`mark[data-m="${hit}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [hit, total]);

  const renderPara = (text: string, key: string) => {
    const start = offsets.get(key);
    if (start === undefined) return text;
    const re = new RegExp(`(${escapeRe(query.trim())})`, 'gi');
    let m = start;
    return text.split(re).map((part, i) =>
      i % 2 === 1 ? (
        <mark key={i} data-m={m} className={m++ === hit ? 'active' : ''}>
          {part}
        </mark>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      )
    );
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(t('copied'));
    } catch {
      toast(t('failed'));
    }
  };

  const fullText = () => docToText(meta.name, pages, pageMarks);
  const baseName = meta.name.replace(/\.[^.]+$/, '');

  const download = () => {
    const blob = new Blob([fullText()], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = baseName + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const share = async () => {
    const text = fullText();
    const file = new File([text], baseName + '.txt', { type: 'text/plain' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: baseName });
      else if (navigator.share) await navigator.share({ title: baseName, text });
      else download();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') download();
    }
  };

  const style = {
    '--fs': settings.fontSize + 'px',
    '--lh': settings.lineHeight,
    '--ff': settings.fontFamily === 'serif' ? 'var(--serif)' : 'var(--sans)',
    '--ta': settings.align,
  } as React.CSSProperties;

  const playing = speech.state === 'playing';

  return (
    <div className="reader">
      <header className="topbar">
        <button className="icon-btn flip" onClick={onBack} aria-label={t('back')}>
          <Icon name="back" />
        </button>
        <div className="title" dir="auto">
          <strong>{meta.name}</strong>
          <span className="muted small">
            {t('page')} {visiblePage + 1} {t('of')} {pages.length}
          </span>
        </div>
        <button className={'icon-btn' + (findOpen ? ' on' : '')} onClick={() => setFindOpen((v) => !v)} aria-label={t('find')}>
          <Icon name="search" />
        </button>
        <button className="icon-btn" onClick={() => setShowExport(true)} aria-label={t('exportOptions')}>
          <Icon name="share" />
        </button>
        <button className="icon-btn" onClick={() => setShowSettings(true)} aria-label={t('settings')}>
          <Icon name="settings" />
        </button>
      </header>

      {findOpen && (
        <div className="findbar">
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('find')} dir="auto" />
          <span className="muted small count">{query.trim().length >= 2 ? (total ? `${hit + 1}/${total}` : t('noResults')) : ''}</span>
          <button className="icon-btn" disabled={!total} onClick={() => setHit((h) => (h - 1 + total) % total)} aria-label="previous">
            <Icon name="up" size={18} />
          </button>
          <button className="icon-btn" disabled={!total} onClick={() => setHit((h) => (h + 1) % total)} aria-label="next">
            <Icon name="down" size={18} />
          </button>
        </div>
      )}

      <div className="scroller" ref={scroller}>
        <article className="text" dir={rtl ? 'rtl' : 'ltr'} style={style}>
          <p className="hint muted small">{t('tapToListen')}</p>
          {pages.map((pg, pi) => (
            <section key={pi} id={`page-${pi}`} className="page">
              <div className="page-head">
                <span>
                  {t('page')} {pi + 1}
                </span>
                {meta.ocrPages.includes(pi) && <span className="badge">{t('ocrBadge')}</span>}
              </div>
              {pg.length === 0 && (
                <p className="page-empty muted" id={`e-${pi}-0`}>
                  {t('emptyPage')}
                </p>
              )}
              {pg.map((para, ri) => {
                const pos = { page: pi, para: ri };
                const isCur = speech.current?.page === pi && speech.current?.para === ri;
                const isSel = selected?.page === pi && selected?.para === ri;
                return (
                  <div key={ri} className="para-wrap">
                    <p
                      id={pid(pos)}
                      dir="auto"
                      className={'para' + (isCur ? ' speaking' : '') + (isSel ? ' selected' : '')}
                      onClick={() => setSelected(isSel ? null : pos)}
                    >
                      {renderPara(para, `${pi}-${ri}`)}
                    </p>
                    {isSel && (
                      <div className="para-actions">
                        <button
                          onClick={() => {
                            speech.play(pos);
                            setSelected(null);
                          }}
                        >
                          <Icon name="play" size={16} /> {t('listenFromHere')}
                        </button>
                        <button
                          onClick={() => {
                            copy(para);
                            setSelected(null);
                          }}
                        >
                          <Icon name="copy" size={16} /> {t('copyParagraph')}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </article>
      </div>

      <footer className="player">
        {speech.supported ? (
          <>
            <button
              className="play"
              aria-label={playing ? t('pause') : speech.state === 'paused' ? t('resume') : t('listen')}
              onClick={() => {
                if (playing) speech.pause();
                else if (speech.state === 'paused') speech.resume();
                else speech.play(meta.position);
              }}
            >
              <Icon name={playing ? 'pause' : 'play'} size={22} />
            </button>
            {speech.state !== 'idle' && (
              <button className="icon-btn" onClick={speech.stop} aria-label={t('stop')}>
                <Icon name="stop" size={18} />
              </button>
            )}
            <button
              className="rate"
              onClick={() => {
                const steps = [0.75, 1, 1.25, 1.5, 1.75, 2];
                const i = steps.findIndex((s) => s >= settings.rate - 0.01);
                update({ rate: steps[(i + 1) % steps.length] });
              }}
              aria-label={t('speed')}
            >
              {settings.rate.toFixed(2).replace(/\.?0+$/, '')}×
            </button>
          </>
        ) : (
          <span className="muted small">{t('noVoices')}</span>
        )}
        <label className="jump">
          <span className="muted small">{t('goToPage')}</span>
          <select
            value={visiblePage}
            onChange={(e) => {
              const p = { page: +e.target.value, para: 0 };
              scrollTo(p, false);
              if (playing) speech.play(p);
            }}
          >
            {pages.map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </footer>

      {showExport && (
        <div className="sheet-backdrop" onClick={() => setShowExport(false)}>
          <div className="sheet" role="dialog" aria-label={t('exportOptions')} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2>{t('exportOptions')}</h2>
              <button className="icon-btn" onClick={() => setShowExport(false)} aria-label={t('done')}>
                <Icon name="close" />
              </button>
            </div>
            <label className="check">
              <input type="checkbox" checked={pageMarks} onChange={(e) => setPageMarks(e.target.checked)} />
              {t('pageMarks')}
            </label>
            <div className="action-list">
              <button onClick={() => copy(fullText())}>
                <Icon name="copy" /> {t('copyAll')}
              </button>
              <button onClick={() => copy(pages[visiblePage].join('\n\n'))}>
                <Icon name="text" /> {t('copyPage')} ({visiblePage + 1})
              </button>
              <button onClick={download}>
                <Icon name="download" /> {t('exportTxt')}
              </button>
              <button onClick={share}>
                <Icon name="share" /> {t('share')}
              </button>
            </div>
            <p className="muted small stats">
              {meta.wordCount.toLocaleString(settings.lang)} {t('words')} ·{' '}
              {pages.flat().join('').length.toLocaleString(settings.lang)} {t('characters')}
            </p>
          </div>
        </div>
      )}

      {showSettings && (
        <SettingsSheet
          settings={settings}
          update={update}
          voices={speech.voices}
          onClose={() => setShowSettings(false)}
          extra={
            onReOcr && (
              <button
                className="secondary"
                onClick={() => {
                  setShowSettings(false);
                  speech.stop();
                  onReOcr();
                }}
              >
                <Icon name="scan" size={18} /> {t('reOcr')}
                <span className="muted small block">{t('reOcrHint')}</span>
              </button>
            )
          }
        />
      )}
    </div>
  );
}
