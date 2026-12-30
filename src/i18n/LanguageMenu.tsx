import { useState } from 'react';
import Button from '@mui/material/Button';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import TranslateRounded from '@mui/icons-material/TranslateRounded';
import { useLanguage, useSharedTexts } from './context';
import { languageNames, languages, type Language } from './languages';

/** Button with the languages, each by its own name. `alsoLoad`: the texts the page has besides those of the app (lazyTexts.ts). */
export function LanguageMenu({ alsoLoad }: { readonly alsoLoad?: (language: Language) => Promise<unknown> }) {
  const { setLanguage } = useLanguage();
  const { language: active, t } = useSharedTexts();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [failed, setFailed] = useState(false);

  const choose = async (language: Language): Promise<void> => {
    setAnchor(null);
    setFailed(false);
    const isReady = await Promise.resolve(alsoLoad?.(language)).then(
      () => true,
      () => false,
    );
    setFailed(!isReady || !(await setLanguage(language)));
  };

  return (
    <>
      <Button
        startIcon={<TranslateRounded />}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ textTransform: 'none' }}
      >
        {t('app.language')}
      </Button>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => setAnchor(null)}
        slotProps={{ list: { 'aria-label': t('app.language') } }}
      >
        {languages.map((language) => (
          <MenuItem
            key={language}
            lang={language}
            role="menuitemradio"
            aria-checked={language === active}
            selected={language === active}
            onClick={() => void choose(language)}
          >
            {languageNames[language]}
          </MenuItem>
        ))}
      </Menu>
      <Snackbar open={failed} autoHideDuration={8000} onClose={() => setFailed(false)} message={t('app.languageFailed')} />
    </>
  );
}
