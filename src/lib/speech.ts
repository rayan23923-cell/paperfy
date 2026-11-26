import { useCallback, useEffect, useRef, useState } from 'react';
import { guessLang, speechChunks } from './text';
import type { DocPages } from './types';

export type SpeechState = 'idle' | 'playing' | 'paused';
export interface Pos {
  page: number;
  para: number;
}

const synth: SpeechSynthesis | undefined = typeof window !== 'undefined' ? window.speechSynthesis : undefined;

export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => synth?.getVoices() ?? []);
  useEffect(() => {
    if (!synth) return;
    const update = () => setVoices(synth.getVoices());
    update();
    synth.addEventListener('voiceschanged', update);
    return () => synth.removeEventListener('voiceschanged', update);
  }, []);
  return voices;
}

function pickVoice(voices: SpeechSynthesisVoice[], uri: string, lang: string) {
  if (uri) {
    const v = voices.find((x) => x.voiceURI === uri);
    if (v) return v;
  }
  const matches = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
  return matches.find((v) => v.localService && v.default) ?? matches.find((v) => v.localService) ?? matches[0];
}

/** Next position that has text, starting at `from` (inclusive). */
function nextPos(pages: DocPages, from: Pos): Pos | null {
  let { page, para } = from;
  while (page < pages.length) {
    if (para < pages[page].length) return { page, para };
    page++;
    para = 0;
  }
  return null;
}

/**
 * Reads a document aloud paragraph by paragraph. Pause cancels speech and
 * resumes from the start of the current paragraph, which is more reliable
 * across browsers than SpeechSynthesis.pause().
 */
export function useSpeech(pages: DocPages | undefined, rate: number, voiceURI: string, onAdvance?: (p: Pos) => void) {
  const voices = useVoices();
  const [state, setState] = useState<SpeechState>('idle');
  const [current, setCurrent] = useState<Pos | null>(null);
  const gen = useRef(0);
  const live = useRef({ pages, rate, voiceURI, voices, onAdvance });
  live.current = { pages, rate, voiceURI, voices, onAdvance };

  const speakFrom = useCallback((start: Pos) => {
    if (!synth || !live.current.pages) return;
    const my = ++gen.current;
    synth.cancel();
    const run = (pos: Pos | null) => {
      if (my !== gen.current) return;
      const pg = live.current.pages!;
      const p = pos && nextPos(pg, pos);
      if (!p) {
        setState('idle');
        setCurrent(null);
        return;
      }
      setCurrent(p);
      live.current.onAdvance?.(p);
      const text = pg[p.page][p.para];
      const lang = guessLang(text);
      const voice = pickVoice(live.current.voices, live.current.voiceURI, lang);
      const chunks = speechChunks(text);
      let i = 0;
      const speakChunk = () => {
        if (my !== gen.current) return;
        if (i >= chunks.length) return run({ page: p.page, para: p.para + 1 });
        const u = new SpeechSynthesisUtterance(chunks[i++]);
        u.rate = live.current.rate;
        u.lang = voice?.lang ?? (lang === 'ar' ? 'ar-SA' : 'en-US');
        if (voice) u.voice = voice;
        u.onend = speakChunk;
        u.onerror = (e) => {
          if (e.error === 'interrupted' || e.error === 'canceled') return;
          speakChunk();
        };
        synth.speak(u);
      };
      speakChunk();
    };
    setState('playing');
    run(start);
  }, []);

  const pause = useCallback(() => {
    gen.current++;
    synth?.cancel();
    setState('paused');
  }, []);

  const resume = useCallback(() => {
    if (current) speakFrom(current);
  }, [current, speakFrom]);

  const stop = useCallback(() => {
    gen.current++;
    synth?.cancel();
    setState('idle');
    setCurrent(null);
  }, []);

  // Apply speed or voice changes immediately while playing.
  useEffect(() => {
    if (state === 'playing' && current) speakFrom(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate, voiceURI]);

  useEffect(() => () => {
    gen.current++;
    synth?.cancel();
  }, []);

  return { supported: !!synth, voices, state, current, play: speakFrom, pause, resume, stop };
}
