import type { LanguageDetectorMiddleware, TolgeePlugin } from '@tolgee/core';
import { throwIfSSR } from './tools/isSSR';

export function detectLanguage(language: string, availableLanguages: string[]) {
  const normalized = language.toLowerCase();
  const exactMatch = availableLanguages.find(
    (l) => l.toLowerCase() === normalized
  );
  if (exactMatch) {
    return exactMatch;
  }

  const getTwoLetters = (fullTag: string) =>
    fullTag.replace(/^(.+?)(-.*)?$/, '$1');

  const preferredTwoLetter = getTwoLetters(normalized);
  const twoLetterMatch = availableLanguages.find(
    (l) => getTwoLetters(l.toLowerCase()) === preferredTwoLetter
  );
  if (twoLetterMatch) {
    return twoLetterMatch;
  }
  return undefined;
}

export function createLanguageDetector(): LanguageDetectorMiddleware {
  return {
    getLanguage({ availableLanguages }) {
      throwIfSSR('LanguageDetector');
      const preferred = window.navigator.language;
      return detectLanguage(preferred, availableLanguages);
    },
  };
}

export const LanguageDetector = (): TolgeePlugin => (tolgee, tools) => {
  tools.setLanguageDetector(createLanguageDetector());
  return tolgee;
};
