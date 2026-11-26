import { useEffect, useState } from 'react';
import { defaultSettings, type Settings } from './types';

const KEY = 'warqa.settings';

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  const lang = navigator.language?.startsWith('ar') ? 'ar' : defaultSettings.lang;
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return { ...defaultSettings, lang, theme: dark ? 'dark' : 'light' };
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      /* storage unavailable */
    }
  }, [settings]);
  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  return [settings, update] as const;
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
