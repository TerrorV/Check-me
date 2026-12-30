// A chunk of its own (texts.ts).
import { bgBG } from '@mui/material/locale';
import { texts as business } from '../i18n/business/bg';
import { texts as shared } from '../i18n/shared/bg';
import { packOf } from './pack';

export const pack = packOf({ ...shared, ...business }, bgBG);
