// A chunk of its own (load.ts). A switched-off feature leaves its texts out of the build (CM-071).
import { enUS } from '@mui/material/locale';
import { texts as core } from './core/en';
import { texts as inventory } from './inventory/en';
import type { LanguagePack } from './messages';
import { texts as recognition } from './recognition/en';
import { texts as scan } from './scan/en';
import { texts as shared } from './shared/en';
import { texts as stores } from './stores/en';

export const pack: LanguagePack = {
  messages: {
    ...shared,
    ...core,
    ...(__FEATURE_INVENTORY__ ? inventory : ({} as typeof inventory)),
    ...(__FEATURE_SCAN__ ? scan : ({} as typeof scan)),
    ...(__FEATURE_RECOGNITION__ ? recognition : ({} as typeof recognition)),
    ...(__FEATURE_STORES__ ? stores : ({} as typeof stores)),
  },
  mui: enUS,
};
