import { useId, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import { useSharedTexts } from '../i18n/context';
import { QrCode } from './QrCode';

interface ShareLinkDialogProps {
  readonly title: string;
  /** What someone with the link can do. */
  readonly text: string;
  readonly link: string;
  /** What the link is for, on the device's share sheet. */
  readonly linkTitle: string;
  readonly testId: string;
  /** Describes the code to screen readers. */
  readonly qrLabel: string;
  readonly qrHint: string;
  /** Below the code, so that a long text does not push the code off a small screen. */
  readonly note?: string;
  /** Between the link and its code. */
  readonly children?: ReactNode;
  readonly onClose: () => void;
}

/**
 * A link that gives access, as text and as a QR code for another phone (PLAN.md D20). Copying and sending need HTTPS (or
 * localhost) and browser support; the text can always be selected.
 */
export function ShareLinkDialog({ title, text, link, linkTitle, testId, qrLabel, qrHint, note, children, onClose }: ShareLinkDialogProps) {
  const { t } = useSharedTexts();
  const titleId = useId();
  const [copied, setCopied] = useState(false);
  // Both are missing in some browsers and on plain http, whatever their types say.
  const { clipboard, share } = navigator as Partial<Navigator>;

  const copy = async (): Promise<void> => {
    try {
      await clipboard?.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false); // refused; the link is there to select
    }
  };
  const send = async (): Promise<void> => {
    try {
      await navigator.share({ title: linkTitle, url: link });
    } catch {
      // The user closed the device's share sheet.
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ overflowWrap: 'anywhere' }}>{text}</DialogContentText>
        <Typography data-testid={testId} sx={{ my: 1, wordBreak: 'break-all', userSelect: 'all' }}>
          {link}
        </Typography>
        {children}
        <QrCode text={link} label={qrLabel} />
        <DialogContentText variant="body2" sx={{ my: 1, textAlign: 'center' }}>
          {qrHint}
        </DialogContentText>
        {note !== undefined && (
          <DialogContentText variant="body2" sx={{ mb: 1 }}>
            {note}
          </DialogContentText>
        )}
        <div role="status">{copied && <Alert severity="success">{t('common.linkCopied')}</Alert>}</div>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button onClick={onClose}>{t('common.close')}</Button>
        {clipboard !== undefined && <Button onClick={() => void copy()}>{t('common.copyLink')}</Button>}
        {share !== undefined && (
          <Button variant="contained" onClick={() => void send()}>
            {t('common.sendLink')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
