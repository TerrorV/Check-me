// A chunk of its own (load.ts). A switched-off feature leaves its texts out of the build (CM-071).
import { bgBG } from '@mui/material/locale';
import { texts as core } from './core/bg';
import { texts as inventory } from './inventory/bg';
import type { LanguagePack } from './messages';
import { texts as recognition } from './recognition/bg';
import { texts as scan } from './scan/bg';

export const pack: LanguagePack = {
  messages: {
    ...core,
    ...(__FEATURE_INVENTORY__ ? inventory : ({} as typeof inventory)),
    ...(__FEATURE_SCAN__ ? scan : ({} as typeof scan)),
    ...(__FEATURE_RECOGNITION__ ? recognition : ({} as typeof recognition)),
  },
  mui: bgBG,
};
