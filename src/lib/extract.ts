import * as pdfjs from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker, type Worker } from 'tesseract.js';
import { linesToParagraphs, plainToParagraphs } from './text';
import type { DocPages } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface Progress {
  stage: 'reading' | 'ocr' | 'loadingOcr';
  done: number;
  total: number;
}

export interface ExtractOptions {
  ocrLangs: string;
  /** Run OCR on pages that have (almost) no embedded text. */
  autoOcr: boolean;
  /** Force OCR on every page. */
  forceOcr?: boolean;
  onProgress?: (p: Progress) => void;
  signal?: AbortSignal;
}

export interface ExtractResult {
  pages: DocPages;
  ocrPages: number[];
}

/** Pages with fewer meaningful characters than this are treated as scanned. */
const MIN_TEXT_CHARS = 25;

const isMark = (it: TextItem) => /^\s*[\u064B-\u065F\u0670\u06D6-\u06ED\uFE70-\uFE7F]+$/.test(it.str);
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR = /[A-Za-z0-9\u00C0-\u024F]/;

/**
 * Join the items of one visual line into logical-order text. Items are sorted
 * by x position (right-to-left for Arabic/Hebrew lines, keeping embedded
 * Latin/number runs left-to-right), gaps become spaces, and Arabic
 * presentation forms are normalized back to regular letters.
 */
function assembleLine(items: TextItem[]): string {
  const rtlCount = items.reduce((n, it) => n + (it.str.match(new RegExp(RTL_CHAR, 'g'))?.length ?? 0), 0);
  const ltrCount = items.reduce((n, it) => n + (it.str.match(new RegExp(LTR_CHAR, 'g'))?.length ?? 0), 0);
  const rtl = rtlCount > ltrCount;
  // Arabic diacritics may arrive as separate glyphs; attach them to their base letter afterwards.
  const marks = items.filter(isMark).map((m) => ({ ...m, str: m.str.trim() }));
  let sorted = items.filter((it) => !isMark(it)).sort((a, b) => (rtl ? b.transform[4] - a.transform[4] : a.transform[4] - b.transform[4]));
  if (rtl) {
    // Restore left-to-right order inside embedded Latin/number runs.
    const out: TextItem[] = [];
    let run: TextItem[] = [];
    const flush = () => {
      // Keep surrounding spaces outside the run.
      const lead: TextItem[] = [];
      const trail: TextItem[] = [];
      while (run.length && !run[0].str.trim()) lead.push(run.shift()!);
      while (run.length && !run[run.length - 1].str.trim()) trail.unshift(run.pop()!);
      out.push(...lead, ...run.reverse(), ...trail);
      run = [];
    };
    for (const it of sorted) {
      const isLtr = LTR_CHAR.test(it.str) && !RTL_CHAR.test(it.str);
      const neutral = !it.str.trim() || /^[\s.,:;%\-/()]+$/.test(it.str);
      if (isLtr || (neutral && run.length)) run.push(it);
      else {
        flush();
        out.push(it);
      }
    }
    flush();
    sorted = out;
  }
  for (const m of marks) {
    const cx = m.transform[4] + m.width / 2;
    let best = -1;
    let bestD = Infinity;
    sorted.forEach((it, i) => {
      if (!/[\u0621-\u064A\u066E-\u06D3\uFB50-\uFDFF\uFE80-\uFEFC]/.test(it.str)) return;
      const d = cx < it.transform[4] ? it.transform[4] - cx : cx > it.transform[4] + it.width ? cx - it.transform[4] - it.width : 0;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best >= 0) sorted[best] = { ...sorted[best], str: sorted[best].str + m.str };
  }
  let text = '';
  let prev: TextItem | null = null;
  for (const it of sorted) {
    if (prev && it.str && !/\s$/.test(text) && !/^\s/.test(it.str)) {
      const h = Math.abs(it.height || it.transform[3]) || 10;
      const gap = rtl ? prev.transform[4] - (it.transform[4] + it.width) : it.transform[4] - (prev.transform[4] + prev.width);
      if (gap > h * 0.22) text += ' ';
    }
    text += it.str;
    if (it.str) prev = it;
  }
  return text.normalize('NFKC');
}

function itemsToParagraphs(items: TextItem[]): string[] {
  type Line = { items: TextItem[]; y: number; h: number };
  const lines: Line[] = [];
  let cur: Line | null = null;
  const looseMarks: TextItem[] = [];
  for (const it of items) {
    if (isMark(it)) {
      looseMarks.push(it);
      if (it.hasEOL && cur) {
        lines.push(cur);
        cur = null;
      }
      continue;
    }
    const y = it.transform[5];
    const h = Math.abs(it.height || it.transform[3]) || 10;
    if (cur && Math.abs(cur.y - y) > h * 0.5 && it.str.trim()) {
      lines.push(cur);
      cur = null;
    }
    if (!cur) cur = { items: [], y, h };
    cur.items.push(it);
    if (it.hasEOL) {
      lines.push(cur);
      cur = null;
    }
  }
  if (cur) lines.push(cur);
  // Give each diacritic to the nearest line that spans its x position.
  for (const m of looseMarks) {
    const x = m.transform[4];
    let best: Line | null = null;
    let bestD = Infinity;
    for (const l of lines) {
      const xs = l.items.map((i) => i.transform[4]);
      const inside = x >= Math.min(...xs) - l.h && x <= Math.max(...xs) + l.h;
      const d = Math.abs(l.y - m.transform[5]) + (inside ? 0 : 1000);
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    best?.items.push(m);
  }

  const nonEmpty = lines.map((l) => ({ ...l, text: assembleLine(l.items) })).filter((l) => l.text.trim());
  // Typical distance between consecutive lines on this page.
  const deltas = nonEmpty
    .slice(1)
    .map((l, i) => Math.abs(nonEmpty[i].y - l.y))
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  const median = deltas.length ? deltas[Math.floor(deltas.length / 2)] : 0;

  return linesToParagraphs(
    nonEmpty.map((l, i) => {
      const next = nonEmpty[i + 1];
      const gap = next ? Math.abs(l.y - next.y) : 0;
      return { text: l.text, gapAfter: !!next && median > 0 && gap > median * 1.45 };
    })
  );
}

class OcrEngine {
  private worker: Promise<Worker> | null = null;
  constructor(private langs: string, private onLoad?: () => void) {}
  get(): Promise<Worker> {
    if (!this.worker) {
      this.onLoad?.();
      const at = (path: string) => new URL(path, document.baseURI).href;
      // Engine and language data are served from public/ocr (see scripts/copy-ocr.mjs).
      this.worker = createWorker(this.langs.split('+'), 1, {
        workerPath: at('./ocr/worker.min.js'),
        corePath: at('./ocr/'),
        langPath: at('./ocr/lang'),
        gzip: true,
      });
    }
    return this.worker;
  }
  async recognize(img: HTMLCanvasElement | Blob): Promise<string> {
    const w = await this.get();
    const { data } = await w.recognize(img);
    return data.text;
  }
  async close() {
    if (this.worker) await (await this.worker).terminate();
  }
}

async function renderPage(page: pdfjs.PDFPageProxy): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale: 1 });
  // Aim for ~2000px on the long edge: good OCR accuracy without huge memory use.
  const scale = Math.min(3, 2000 / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

export async function extractPdf(data: ArrayBuffer, opts: ExtractOptions): Promise<ExtractResult> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const total = doc.numPages;
  const pages: DocPages = [];
  const ocrPages: number[] = [];
  const ocr = new OcrEngine(opts.ocrLangs, () => opts.onProgress?.({ stage: 'loadingOcr', done: 0, total }));
  try {
    for (let i = 1; i <= total; i++) {
      if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const page = await doc.getPage(i);
      let paras: string[] = [];
      if (!opts.forceOcr) {
        const content = await page.getTextContent();
        paras = itemsToParagraphs(content.items.filter((x): x is TextItem => 'str' in x));
      }
      const chars = paras.join('').replace(/\s/g, '').length;
      if (opts.forceOcr || (opts.autoOcr && chars < MIN_TEXT_CHARS)) {
        opts.onProgress?.({ stage: 'ocr', done: i - 1, total });
        const canvas = await renderPage(page);
        const text = await ocr.recognize(canvas);
        const ocrParas = plainToParagraphs(text);
        if (ocrParas.join('').replace(/\s/g, '').length > chars) {
          paras = ocrParas;
          ocrPages.push(i - 1);
        }
        canvas.width = canvas.height = 0;
      }
      pages.push(paras);
      page.cleanup();
      opts.onProgress?.({ stage: 'reading', done: i, total });
    }
  } finally {
    await ocr.close();
    await doc.destroy();
  }
  return { pages, ocrPages };
}

export async function extractImage(file: Blob, opts: ExtractOptions): Promise<ExtractResult> {
  const ocr = new OcrEngine(opts.ocrLangs, () => opts.onProgress?.({ stage: 'loadingOcr', done: 0, total: 1 }));
  try {
    opts.onProgress?.({ stage: 'ocr', done: 0, total: 1 });
    const text = await ocr.recognize(file);
    opts.onProgress?.({ stage: 'reading', done: 1, total: 1 });
    return { pages: [plainToParagraphs(text)], ocrPages: [0] };
  } finally {
    await ocr.close();
  }
}

export async function extractText(file: Blob): Promise<ExtractResult> {
  const text = await file.text();
  // Treat form feeds as page breaks; otherwise one page per ~40 paragraphs.
  const chunks = text.split('\f');
  const pages: DocPages = [];
  for (const c of chunks) {
    const paras = plainToParagraphs(c);
    for (let i = 0; i < paras.length; i += 40) pages.push(paras.slice(i, i + 40));
  }
  return { pages: pages.length ? pages : [[]], ocrPages: [] };
}
