import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AppLanguage } from '../utils/formatters';
import { TRANSLATIONS, type TranslationPack } from './translations';

interface I18nContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  t: TranslationPack;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en-IN',
  setLang: () => undefined,
  t: TRANSLATIONS['en-IN'],
});

export function I18nProvider({ children }: { children: ReactNode }) {
  // Indian English ('en-IN') is compulsory primary language; Gujarati ('gu') is toggleable anytime
  const [lang, setLang] = useState<AppLanguage>('en-IN');

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <I18nContext.Provider value={{ lang, setLang, t: TRANSLATIONS[lang] }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LanguageSwitcher({
  darkSurface = false,
}: {
  darkSurface?: boolean;
}) {
  const { lang, setLang, t } = useI18n();

  return (
    <div
      role="group"
      aria-label="Language selection"
      className={`inline-flex items-center gap-0.5 p-0.5 rounded-full border shrink-0 ${
        darkSurface
          ? 'bg-white/10 border-white/20 text-white'
          : 'bg-[#ECEEF1] border-[#D4D8DF] text-[#11161D]'
      }`}
    >
      <button
        type="button"
        onClick={() => setLang('en-IN')}
        className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          lang === 'en-IN'
            ? 'bg-white text-[#11161D] shadow-sm'
            : darkSurface
              ? 'text-white/80 hover:text-white'
              : 'text-[#525C68] hover:text-[#11161D]'
        }`}
      >
        <span className="sm:hidden">EN</span>
        <span className="hidden sm:inline">{t.langEnIn}</span>
      </button>
      <button
        type="button"
        onClick={() => setLang('gu')}
        className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          lang === 'gu'
            ? 'bg-white text-[#11161D] shadow-sm'
            : darkSurface
              ? 'text-white/80 hover:text-white'
              : 'text-[#525C68] hover:text-[#11161D]'
        }`}
      >
        <span className="sm:hidden">ગુ</span>
        <span className="hidden sm:inline">{t.langGu}</span>
      </button>
    </div>
  );
}
