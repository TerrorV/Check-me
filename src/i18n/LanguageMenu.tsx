import { useState } from 'react';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import TranslateRounded from '@mui/icons-material/TranslateRounded';
import { useLanguage } from './context';
import { languageNames, languages, type Language } from './languages';

/** App bar button with the languages, each by its own name. */
export function LanguageMenu() {
  const { texts, setLanguage } = useLanguage();
  const { language: active, t } = texts;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [failed, setFailed] = useState(false);

  const choose = async (language: Language): Promise<void> => {
    setAnchor(null);
    setFailed(false);
    setFailed(!(await setLanguage(language)));
  };

  return (
    <>
      <IconButton
        color="inherit"
        aria-label={t('app.language')}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        <TranslateRounded />
      </IconButton>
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
