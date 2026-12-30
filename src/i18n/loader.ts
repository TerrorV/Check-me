import type { Language } from './languages';
import { createTexts, type LanguagePack, type Texts } from './messages';

/** The languages of one of the two apps: each is a chunk, downloaded when it is used. */
export interface LanguageLoader {
  /** The texts when they are already here, else null. */
  readonly loaded: (language: Language) => Texts | null;
  readonly load: (language: Language) => Promise<Texts>;
  /** The first of these languages that can be loaded; rejects when none can. */
  readonly loadFirst: (candidates: readonly Language[]) => Promise<Texts>;
}

export function createLanguageLoader(packs: Readonly<Record<Language, () => Promise<{ readonly pack: LanguagePack }>>>): LanguageLoader {
  const known = new Map<Language, Texts>();

  const load = async (language: Language): Promise<Texts> => {
    const texts = known.get(language) ?? createTexts(language, (await packs[language]()).pack);
    known.set(language, texts);
    return texts;
  };

  return {
    loaded: (language) => known.get(language) ?? null,
    load,
    loadFirst: async (candidates) => {
      let failure: unknown;
      for (const language of candidates) {
        try {
          return await load(language);
        } catch (error) {
          failure = error;
        }
      }
      throw failure;
    },
  };
}
