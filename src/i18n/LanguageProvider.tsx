import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { LanguageContext } from './context';
import { languages, rememberLanguage, startLanguage, type Language } from './languages';
import { loadedLanguage, loadFirst, loadLanguage } from './load';
import type { Texts } from './messages';

/** For the one moment without any language: no catalogue could be loaded. */
const reloadInEveryLanguage = 'Reload · Презареди · Recargar';

/** Loads the start language, then shows the app in it; `<html lang>` follows the active language. */
export function LanguageProvider({ children }: { readonly children: ReactNode }) {
  const [texts, setTexts] = useState<Texts | null>(() => loadedLanguage(startLanguage()));
  const [failed, setFailed] = useState(false);
  const lastChoice = useRef(0);

  useEffect(() => {
    if (texts !== null) {
      document.documentElement.lang = texts.language;
      return;
    }
    let stopped = false;
    // Another language is better than no app.
    loadFirst([startLanguage(), ...languages]).then(
      (first) => {
        if (!stopped) {
          setTexts(first);
        }
      },
      () => {
        if (!stopped) {
          setFailed(true);
        }
      },
    );
    return () => {
      stopped = true;
    };
  }, [texts]);

  const setLanguage = useCallback(async (language: Language): Promise<boolean> => {
    lastChoice.current += 1;
    const choice = lastChoice.current;
    try {
      const next = await loadLanguage(language);
      // A slower, earlier choice must not replace a later one.
      if (choice === lastChoice.current) {
        rememberLanguage(language);
        setTexts(next);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  if (texts === null) {
    return failed ? (
      <button type="button" onClick={() => window.location.reload()}>
        {reloadInEveryLanguage}
      </button>
    ) : null;
  }
  return <LanguageContext value={{ texts, setLanguage }}>{children}</LanguageContext>;
}
