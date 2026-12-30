import { useSyncExternalStore } from 'react';
import Button from '@mui/material/Button';
import Snackbar from '@mui/material/Snackbar';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import { describeFailure } from '../inventory/failures';
import { dayOf, daysSince, toDate } from './day';
import { moneyText } from './money';
import type { ReceiptNotice as Notice, ReceiptOutbox } from './ReceiptOutbox';

/** "You saved this one on Monday." */
function existsText({ savedAt = '', byOther = false }: Notice, { t, language, formatDate }: Texts): string {
  const day = dayOf(new Date(savedAt));
  const ago = Math.max(0, daysSince(day));
  if (ago < 2) {
    const when = new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(-ago, 'day');
    return t(byOther ? 'recognition.receipt.existsOther' : 'recognition.receipt.exists', { when });
  }
  // A week ago the day has the name of today.
  const when = ago < 7 ? new Intl.DateTimeFormat(language, { weekday: 'long' }).format(toDate(day)) : formatDate(toDate(day));
  return t(byOther ? 'recognition.receipt.existsOtherOn' : 'recognition.receipt.existsOn', { when });
}

function noticeText(notice: Notice, texts: Texts): string {
  const { t } = texts;
  const { state, failure, receipt } = notice;
  const amount = moneyText(receipt.total, receipt.currency, texts);
  const what = receipt.shop === undefined ? amount : t('recognition.receipt.at', { amount, shop: receipt.shop });
  switch (state) {
    case 'exists':
      return existsText(notice, texts);
    case 'refused':
      return t('recognition.receipt.refused', { what, reason: failure === undefined ? '' : describeFailure(failure, texts).text }).trim();
    default:
      return t(`recognition.receipt.${state}`, { what });
  }
}

/** One line about the receipt that was confirmed: "29.75 EUR at dm saved", with "Undo". */
export function ReceiptNotice({ receipts }: { readonly receipts: ReceiptOutbox }) {
  const texts = useTexts();
  const notice = useSyncExternalStore(receipts.subscribe, receipts.getNotice);
  if (notice === null) {
    return null;
  }
  const canUndo = notice.state === 'saved' || notice.state === 'waiting';
  return (
    <Snackbar
      key={`${notice.id} ${notice.state}`}
      open
      autoHideDuration={10_000}
      onClose={(_, reason) => reason !== 'clickaway' && receipts.dismissNotice()}
      message={noticeText(notice, texts)}
      action={
        canUndo && (
          <Button color="inherit" size="small" onClick={() => void receipts.undo()}>
            {texts.t('recognition.receipt.undo')}
          </Button>
        )
      }
      sx={{ zIndex: 'drawer' }} // below a dialog: it would hide the buttons of the next sheet
      slotProps={{ content: { sx: { overflowWrap: 'anywhere' } } }}
    />
  );
}
