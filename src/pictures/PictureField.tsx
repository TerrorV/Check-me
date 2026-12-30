import { useRef, type RefObject } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import PhotoLibraryRounded from '@mui/icons-material/PhotoLibraryRounded';
import { useTexts } from '../i18n/context';
import type { Item, ListView } from '../store/types';
import { EarlierPicture } from './EarlierPicture';
import { FileInput } from './FileInput';
import { isRefused } from './isRefused';
import { PictureNotice } from './PictureNotice';
import { RefusedPictures } from './RefusedPictures';
import { useEarlierPicture } from './useEarlierPicture';
import { usePicture } from './usePicture';
import type { PictureKeeper } from './usePictureKeeper';

interface PictureFieldProps {
  readonly list: ListView;
  readonly item: Item;
  readonly pictures: PictureKeeper;
}

/** Takes, chooses, replaces or removes the picture of an item; each is kept at once and can be undone. */
export function PictureField({ list, item, pictures }: PictureFieldProps) {
  const { t } = useTexts();
  const view = usePicture(item.picture ?? null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const earlier = useEarlierPicture(item);
  const { busy } = pictures;
  const change = pictures.change?.itemId === item.id ? pictures.change : null;

  const open = (input: RefObject<HTMLInputElement | null>): void => {
    pictures.expect(item);
    input.current?.click();
  };
  const picked = (file: File): Promise<void> => pictures.give(item, file);

  const hasPicture = item.picture !== undefined && view.state !== 'missing';
  return (
    <Box role="group" aria-label={t('picture.heading')} sx={{ mt: 1 }}>
      <Typography variant="body2" color="text.secondary" aria-hidden>
        {t('picture.heading')}
      </Typography>
      {view.state === 'ready' && hasPicture && (
        <Box
          component="img"
          src={view.url}
          alt={t('picture.of', { name: item.name })}
          sx={{ display: 'block', maxWidth: '100%', maxHeight: 160, objectFit: 'contain', borderRadius: 1, my: 1 }}
        />
      )}
      {view.state === 'unavailable' && hasPicture && (
        <Alert severity="info" sx={{ my: 1 }}>
          {t('picture.unavailable')}
        </Alert>
      )}
      <RefusedPictures list={list} itemId={item.id} />
      {change !== null && !(change.state === 'kept' && isRefused(list, item.id)) && <PictureNotice change={change} sx={{ my: 1 }} />}
      <Box aria-live="polite">
        {change?.state === 'preparing' && (
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center', py: 1 }}>
            <CircularProgress size={20} aria-hidden />
            <Typography variant="body2">{t('picture.shrinking')}</Typography>
          </Stack>
        )}
      </Box>
      {earlier !== null && !busy && (
        <EarlierPicture name={item.name} picture={earlier} onUse={() => void pictures.reuse(item, earlier)} sx={{ my: 1 }} />
      )}
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', mt: 0.5 }}>
        <Button size="small" disabled={busy} startIcon={<PhotoCameraRounded />} onClick={() => open(cameraInput)}>
          {t('picture.take')}
        </Button>
        <Button size="small" disabled={busy} startIcon={<PhotoLibraryRounded />} onClick={() => open(fileInput)}>
          {t('picture.choose')}
        </Button>
        {hasPicture && (
          <Button size="small" color="error" disabled={busy} startIcon={<DeleteOutlineRounded />} onClick={() => void pictures.remove(item)}>
            {t('picture.remove')}
          </Button>
        )}
      </Stack>
      <FileInput ref={cameraInput} camera label={t('picture.fromCamera')} onPicked={picked} onNone={pictures.expectNone} />
      <FileInput ref={fileInput} label={t('picture.fromDevice')} onPicked={picked} onNone={pictures.expectNone} />
    </Box>
  );
}
