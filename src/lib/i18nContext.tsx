import { createContext, useContext } from 'react';
import { dicts, type TKey } from './i18n';
import type { Lang } from './types';

export const LangContext = createContext<Lang>('ar');

export function useT() {
  const lang = useContext(LangContext);
  return (k: TKey) => dicts[lang][k];
}
