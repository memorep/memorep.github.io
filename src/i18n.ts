import { tr, type Dict } from './locales/tr';
import { en } from './locales/en';
import { es } from './locales/es';
import { de } from './locales/de';
import { fr } from './locales/fr';
import { ru } from './locales/ru';
import { pt } from './locales/pt';
import { it } from './locales/it';
import { pl } from './locales/pl';

// Flag SVGs from flag-icons (MIT): https://github.com/lipis/flag-icons
import flagGb from 'flag-icons/flags/4x3/gb.svg';
import flagTr from 'flag-icons/flags/4x3/tr.svg';
import flagEs from 'flag-icons/flags/4x3/es.svg';
import flagDe from 'flag-icons/flags/4x3/de.svg';
import flagFr from 'flag-icons/flags/4x3/fr.svg';
import flagRu from 'flag-icons/flags/4x3/ru.svg';
import flagBr from 'flag-icons/flags/4x3/br.svg';
import flagIt from 'flag-icons/flags/4x3/it.svg';
import flagPl from 'flag-icons/flags/4x3/pl.svg';

export interface Language {
  code: string;
  name: string;
  flag: string;
  locale: string;
  dict: Dict;
}

export const languages: Language[] = [
  { code: 'en', name: 'English', flag: flagGb, locale: 'en-GB', dict: en },
  { code: 'tr', name: 'Türkçe', flag: flagTr, locale: 'tr-TR', dict: tr },
  { code: 'es', name: 'Español', flag: flagEs, locale: 'es-ES', dict: es },
  { code: 'de', name: 'Deutsch', flag: flagDe, locale: 'de-DE', dict: de },
  { code: 'fr', name: 'Français', flag: flagFr, locale: 'fr-FR', dict: fr },
  { code: 'ru', name: 'Русский', flag: flagRu, locale: 'ru-RU', dict: ru },
  { code: 'pt', name: 'Português', flag: flagBr, locale: 'pt-BR', dict: pt },
  { code: 'it', name: 'Italiano', flag: flagIt, locale: 'it-IT', dict: it },
  { code: 'pl', name: 'Polski', flag: flagPl, locale: 'pl-PL', dict: pl },
];

const LANG_KEY = 'opening-trainer-lang';
const byCode = (code: string | null | undefined) => languages.find(l => l.code === code);

function detect(): Language {
  const saved = byCode(localStorage.getItem(LANG_KEY));
  if (saved) return saved;
  for (const pref of navigator.languages ?? [navigator.language]) {
    const hit = byCode(pref.toLowerCase().split('-')[0]);
    if (hit) return hit;
  }
  return languages[0];
}

export let current: Language = detect();
export let t: Dict = current.dict;
document.documentElement.lang = current.code;

export function setLang(code: string) {
  const l = byCode(code);
  if (!l) return;
  localStorage.setItem(LANG_KEY, code);
  current = l;
  t = l.dict;
  document.documentElement.lang = code;
}

export const locale = () => current.locale;
