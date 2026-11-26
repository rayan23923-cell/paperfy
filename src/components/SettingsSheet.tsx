import { useT } from '../lib/i18nContext';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

interface Props {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  voices: SpeechSynthesisVoice[];
  onClose: () => void;
  extra?: React.ReactNode;
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

const OCR_LANGS: [string, string][] = [
  ['ara+eng', 'العربية + English'],
  ['ara', 'العربية'],
  ['eng', 'English'],
  ['eng+fra', 'English + Français'],
  ['ara+eng+fra', 'العربية + English + Français'],
];

export function SettingsSheet({ settings, update, voices, onClose, extra }: Props) {
  const t = useT();
  const usable = voices.filter((v) => /^(ar|en)/i.test(v.lang));
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={t('settings')} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t('settings')}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t('done')}>
            <Icon name="close" />
          </button>
        </div>

        <section>
          <h3>{t('readingSettings')}</h3>
          <label>{t('theme')}</label>
          <Segmented
            value={settings.theme}
            onChange={(theme) => update({ theme })}
            options={[
              ['light', t('light')],
              ['sepia', t('sepia')],
              ['dark', t('dark')],
            ]}
          />
          <label>
            {t('fontSize')} <span className="muted">{settings.fontSize}px</span>
          </label>
          <input type="range" min={14} max={32} value={settings.fontSize} onChange={(e) => update({ fontSize: +e.target.value })} />
          <label>
            {t('lineHeight')} <span className="muted">{settings.lineHeight.toFixed(1)}</span>
          </label>
          <input type="range" min={1.3} max={2.4} step={0.1} value={settings.lineHeight} onChange={(e) => update({ lineHeight: +e.target.value })} />
          <label>{t('font')}</label>
          <Segmented
            value={settings.fontFamily}
            onChange={(fontFamily) => update({ fontFamily })}
            options={[
              ['sans', t('sans')],
              ['serif', t('serif')],
            ]}
          />
          <label>{t('align')}</label>
          <Segmented
            value={settings.align}
            onChange={(align) => update({ align })}
            options={[
              ['start', t('alignStart')],
              ['justify', t('justify')],
            ]}
          />
        </section>

        <section>
          <h3>{t('listen')}</h3>
          <label>
            {t('speed')} <span className="muted">{settings.rate.toFixed(2)}×</span>
          </label>
          <input type="range" min={0.5} max={2} step={0.05} value={settings.rate} onChange={(e) => update({ rate: +e.target.value })} />
          <label htmlFor="voice">{t('voice')}</label>
          {usable.length ? (
            <select id="voice" value={settings.voiceURI} onChange={(e) => update({ voiceURI: e.target.value })}>
              <option value="">{t('autoVoice')}</option>
              {usable.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          ) : (
            <p className="muted small">{t('noVoices')}</p>
          )}
        </section>

        <section>
          <h3>{t('ocr')}</h3>
          <label htmlFor="ocrl">{t('ocrLangs')}</label>
          <select id="ocrl" value={settings.ocrLangs} onChange={(e) => update({ ocrLangs: e.target.value })}>
            {OCR_LANGS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <label className="check">
            <input type="checkbox" checked={settings.autoOcr} onChange={(e) => update({ autoOcr: e.target.checked })} />
            {t('autoOcr')}
          </label>
          {extra}
        </section>

        <section>
          <h3>{t('language')}</h3>
          <Segmented
            value={settings.lang}
            onChange={(lang) => update({ lang })}
            options={[
              ['ar', 'العربية'],
              ['en', 'English'],
            ]}
          />
        </section>
      </div>
    </div>
  );
}
