import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Language } from '../domain/types';
import { resources } from './resources';

const STORAGE_KEY = 'ayn_ashyai_lang';

export function getInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === 'ar' || saved === 'en') return saved;
  const browserLang = navigator.language?.toLowerCase() ?? 'en';
  return browserLang.startsWith('ar') ? 'ar' : 'en';
}

export function applyDocumentDirection(lang: Language) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'أين أشيائي؟' : 'Where Are My Things? — أين أشيائي؟';
}

const initialLang = getInitialLanguage();

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLang,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

applyDocumentDirection(initialLang);

export function setAppLanguage(lang: Language) {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, lang);
  }
  void i18n.changeLanguage(lang);
  applyDocumentDirection(lang);
}

export default i18n;
