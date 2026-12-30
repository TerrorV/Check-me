import { useCallback } from 'react';
import Alert, { type AlertProps } from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { useTexts } from '../i18n/context';

interface EarlierPictureProps {
  readonly name: string;
  readonly picture: Blob;
  readonly onUse: () => void;
  readonly onClose?: () => void;
  readonly sx?: AlertProps['sx'];
}

/** Offers the picture an item of the same name had before it was removed; it is used on a tap only. */
export function EarlierPicture({ name, picture, onUse, onClose, sx }: EarlierPictureProps) {
  const { t } = useTexts();
  const show = useCallback(
    (image: HTMLImageElement) => {
      const url = URL.createObjectURL(picture);
      image.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [picture],
  );
  return (
    <Alert
      severity="info"
      role="status"
      icon={<Box component="img" ref={show} alt="" sx={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 1 }} />}
      sx={{ alignItems: 'center', overflowWrap: 'anywhere', ...sx }}
      action={
        <>
          <Button color="inherit" size="small" onClick={onUse} sx={{ whiteSpace: 'nowrap' }}>
            {t('picture.earlier.use')}
          </Button>
          {onClose !== undefined && (
            <IconButton color="inherit" size="small" aria-label={t('common.close')} onClick={onClose}>
              <CloseRounded fontSize="small" />
            </IconButton>
          )}
        </>
      }
    >
      {t('picture.earlier', { name })}
    </Alert>
  );
}
