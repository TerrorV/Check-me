import type { RefObject } from 'react';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import PhotoLibraryRounded from '@mui/icons-material/PhotoLibraryRounded';
import { writeAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import { FileInput } from '../pictures/FileInput';
import type { PhotoReader } from './usePhotoReader';

interface PhotoFieldsProps {
  readonly reader: PhotoReader;
  readonly camera: RefObject<HTMLInputElement | null>;
  readonly files: RefObject<HTMLInputElement | null>;
}

/** The hidden fields for a photo. They stand outside the steps of a dialog, to outlive the switch to "busy". */
export function PhotoFields({ reader, camera, files }: PhotoFieldsProps) {
  const { t } = useTexts();
  const giveUp = (): void => writeAwaitedPicture(null);
  return (
    <>
      <FileInput ref={camera} camera label={t('recognition.fromCamera')} onPicked={reader.pick} onNone={giveUp} />
      <FileInput ref={files} label={t('recognition.fromDevice')} onPicked={reader.pick} onNone={giveUp} />
    </>
  );
}

interface PhotoButtonsProps extends PhotoFieldsProps {
  /** Leads to where the owner of a household enters a key of their own; undefined for anyone else. */
  readonly onOwnKey?: () => void;
}

/** The ways to a photo, and out of what went wrong with the last one. */
export function PhotoButtons({ reader, camera, files, onOwnKey }: PhotoButtonsProps) {
  const { t } = useTexts();
  const { again = false, noneLeft = false } = reader.step.kind === 'choose' ? reader.step : {};
  return (
    <Stack spacing={1}>
      {again && (
        <Button variant="outlined" onClick={reader.tryAgain}>
          {t('inventory.tryAgain')}
        </Button>
      )}
      {noneLeft && onOwnKey !== undefined && (
        <Button variant="contained" onClick={onOwnKey}>
          {t('recognition.setup.ownKey')}
        </Button>
      )}
      <Button variant={noneLeft ? 'outlined' : 'contained'} startIcon={<PhotoCameraRounded />} onClick={() => reader.open(camera)}>
        {t('recognition.take')}
      </Button>
      <Button variant="outlined" startIcon={<PhotoLibraryRounded />} onClick={() => reader.open(files)}>
        {t('recognition.choose')}
      </Button>
    </Stack>
  );
}

/** What is being done with the photo. */
export function Busy({ text }: { readonly text: string }) {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center', py: 2 }}>
      <CircularProgress size={24} aria-hidden />
      <Typography>{text}</Typography>
    </Stack>
  );
}
