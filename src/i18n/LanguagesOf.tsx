import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { LanguageContext } from './context';
import { languages, rememberLanguage, startLanguage, type Language } from './languages';
import type { LanguageLoader } from './loader';
import type { Texts } from './messages';

/** For the one moment without any language: no catalogue could be loaded. */
const reloadInEveryLanguage = 'Reload · Презареди · Recargar';

/** Loads the start language of an app, then shows the app in it; `<html lang>` follows the active language. */
export function LanguagesOf({ loader, children }: { readonly loader: LanguageLoader; readonly children: ReactNode }) {
  const [texts, setTexts] = useState<Texts | null>(() => loader.loaded(startLanguage()));
  const [failed, setFailed] = useState(false);
  const lastChoice = useRef(0);

  useEffect(() => {
    if (texts !== null) {
      document.documentElement.lang = texts.language;
      return;
    }
    let stopped = false;
    // Another language is better than no app.
    loader.loadFirst([startLanguage(), ...languages]).then(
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
  }, [texts, loader]);

  const setLanguage = useCallback(async (language: Language): Promise<boolean> => {
    lastChoice.current += 1;
    const choice = lastChoice.current;
    try {
      const next = await loader.load(language);
      // A slower, earlier choice must not replace a later one.
      if (choice === lastChoice.current) {
        rememberLanguage(language);
        setTexts(next);
      }
      return true;
    } catch {
      return false;
    }
  }, [loader]);

  if (texts === null) {
    return failed ? (
      <button type="button" onClick={() => window.location.reload()}>
        {reloadInEveryLanguage}
      </button>
    ) : null;
  }
  return <LanguageContext value={{ texts, setLanguage }}>{children}</LanguageContext>;
}
