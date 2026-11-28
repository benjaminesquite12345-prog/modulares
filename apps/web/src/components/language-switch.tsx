'use client';
import { useI18n } from '@/i18n';

export function LanguageSwitch() {
  const { locale, setLocale, d } = useI18n();
  return (
    <div role="group" aria-label={d.common.language} className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-xs">
      {(['es', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLocale(l)}
          aria-pressed={locale === l}
          className={`rounded px-2 py-1 font-medium uppercase ${locale === l ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
