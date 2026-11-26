const ARABIC = /[֐-ࣿיִ-﷿ﹰ-﻿]/g;
const LATIN = /[A-Za-zÀ-ɏ]/g;

/** True when the text is mostly right-to-left script. */
export function isRtl(text: string): boolean {
  const sample = text.slice(0, 2000);
  const r = sample.match(ARABIC)?.length ?? 0;
  const l = sample.match(LATIN)?.length ?? 0;
  return r > l;
}

/** BCP-47 language guess for speech: Arabic or English. */
export function guessLang(text: string): 'ar' | 'en' {
  return isRtl(text) ? 'ar' : 'en';
}

export function countWords(pages: string[][]): number {
  let n = 0;
  for (const p of pages) for (const para of p) n += para.split(/\s+/).filter(Boolean).length;
  return n;
}

const SENTENCE_END = /[.!?؟:;؛"”»)\]]$/;

/**
 * Turn raw lines into paragraphs. A blank line or a large vertical gap starts
 * a new paragraph; otherwise lines are joined, with end-of-line hyphens removed.
 */
export function linesToParagraphs(lines: { text: string; gapAfter: boolean }[]): string[] {
  const paras: string[] = [];
  let cur = '';
  for (const { text, gapAfter } of lines) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (!t) {
      if (cur) paras.push(cur);
      cur = '';
      continue;
    }
    if (!cur) cur = t;
    else if (/[A-Za-z]-$/.test(cur)) cur = cur.slice(0, -1) + t;
    else cur += ' ' + t;
    if (gapAfter) {
      paras.push(cur);
      cur = '';
    }
  }
  if (cur) paras.push(cur);
  return paras;
}

/** Split plain text (e.g. OCR output or a .txt file) into paragraphs. */
export function plainToParagraphs(text: string): string[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: { text: string; gapAfter: boolean }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const next = (lines[i + 1] ?? '').trim();
    // A short line ending a sentence is likely the last line of a paragraph.
    const ends = SENTENCE_END.test(t) && t.length < 60;
    out.push({ text: t, gapAfter: !next || ends });
  }
  return linesToParagraphs(out);
}

/** Split a paragraph into speakable chunks (browsers cut very long utterances). */
export function speechChunks(para: string, max = 220): string[] {
  if (para.length <= max) return [para];
  const parts = para.match(/[^.!?؟؛;]+[.!?؟؛;]*\s*/g) ?? [para];
  const out: string[] = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + p).length > max && cur) {
      out.push(cur.trim());
      cur = '';
    }
    if (p.length > max) {
      // Very long sentence: break on commas or spaces.
      const words = p.split(/(?<=[,،])\s+|\s+/);
      for (const w of words) {
        if ((cur + ' ' + w).length > max && cur) {
          out.push(cur.trim());
          cur = '';
        }
        cur += (cur ? ' ' : '') + w;
      }
    } else cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function docToText(name: string, pages: string[][], withPageMarks: boolean): string {
  const body = pages
    .map((p, i) => (withPageMarks ? `— ${i + 1} —\n\n` : '') + p.join('\n\n'))
    .join('\n\n');
  return withPageMarks ? `${name}\n\n${body}\n` : body + '\n';
}
