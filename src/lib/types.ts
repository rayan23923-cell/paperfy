export interface DocMeta {
  id: string;
  name: string;
  kind: 'pdf' | 'image' | 'text';
  size: number;
  addedAt: number;
  openedAt: number;
  pageCount: number;
  wordCount: number;
  ocrPages: number[];
  /** Reading position: page index and paragraph index within that page. */
  position: { page: number; para: number };
}

/** Each page is a list of paragraphs. */
export type DocPages = string[][];

export type Theme = 'light' | 'sepia' | 'dark';
export type Lang = 'ar' | 'en';

export interface Settings {
  lang: Lang;
  theme: Theme;
  fontSize: number;
  lineHeight: number;
  fontFamily: 'sans' | 'serif';
  align: 'start' | 'justify';
  rate: number;
  voiceURI: string;
  ocrLangs: string;
  autoOcr: boolean;
}

export const defaultSettings: Settings = {
  lang: 'ar',
  theme: 'light',
  fontSize: 19,
  lineHeight: 1.8,
  fontFamily: 'sans',
  align: 'start',
  rate: 1,
  voiceURI: '',
  ocrLangs: 'ara+eng',
  autoOcr: true,
};
