import { useEffect, useEffectEvent, type RefObject } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import PhotoLibraryRounded from '@mui/icons-material/PhotoLibraryRounded';
import { writeAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { FileInput } from '../pictures/FileInput';
import { Disclosure } from './Disclosure';
import { photoTexts, type PhotoPurpose } from './modes';
import type { PhotoReader } from './usePhotoReader';
import type { PhotoSource } from './usePhotoSource';

interface PhotoFieldsProps {
  readonly camera: RefObject<HTMLInputElement | null>;
  readonly files: RefObject<HTMLInputElement | null>;
  readonly onPicked: (photo: Blob) => Promise<void>;
  /** They can be opened now; a dialog shows what is in it only after its own first effects. */
  readonly onShown: () => void;
}

/** The hidden fields for a photo. They stand outside the steps of a dialog, to outlive the switch to "busy". */
export function PhotoFields({ camera, files, onPicked, onShown }: PhotoFieldsProps) {
  const { t } = useTexts();
  const giveUp = (): void => writeAwaitedPicture(null);
  const tell = useEffectEvent(onShown);
  useEffect(() => tell(), []);
  return (
    <>
      <FileInput ref={camera} camera label={t('recognition.fromCamera')} onPicked={onPicked} onNone={giveUp} />
      <FileInput ref={files} label={t('recognition.fromDevice')} onPicked={onPicked} onNone={giveUp} />
    </>
  );
}

interface PhotoButtonsProps {
  readonly purpose: PhotoPurpose;
  readonly reader: PhotoReader;
  readonly source: PhotoSource;
  /** What the last photo was good for, if not for anything. */
  readonly nothing?: string;
  /** Leads to where the owner of a household enters a key of their own; undefined for anyone else. */
  readonly onOwnKey?: () => void;
}

/** Instead of the camera in the app: the ways to a photo, and out of what went wrong with the last one. */
export function PhotoButtons({ purpose, reader: { step, hasPhoto, tryAgain }, source, nothing, onOwnKey }: PhotoButtonsProps) {
  const { t } = useTexts();
  const { error, again = false, noneLeft = false } = step.kind === 'choose' ? step : {};
  const { problem } = source;
  // On plain http, or in an old browser, there is nothing the user can do about it, and the buttons work.
  const noPicture = problem === null || problem === 'insecure' || problem === 'unsupported' ? null : problem;
  return (
    <Stack spacing={2}>
      {error !== undefined && <ProblemAlert problem={error} />}
      {nothing !== undefined && <Alert severity="info">{nothing}</Alert>}
      {error === undefined && noPicture !== null && <Alert severity="warning">{t(`recognition.camera.${noPicture}`)}</Alert>}
      <Typography>{t(photoTexts[purpose].hint)}</Typography>
      {source.isWaiting && <Busy text={t('recognition.setup.wait')} />}
      <Stack spacing={1}>
        {again && (
          <Button variant="outlined" onClick={tryAgain}>
            {t('inventory.tryAgain')}
          </Button>
        )}
        {noneLeft && onOwnKey !== undefined && (
          <Button variant="contained" onClick={onOwnKey}>
            {t('recognition.setup.ownKey')}
          </Button>
        )}
        <Button variant={noneLeft ? 'outlined' : 'contained'} startIcon={<PhotoCameraRounded />} onClick={source.take}>
          {t(hasPhoto ? 'recognition.another' : 'recognition.take')}
        </Button>
        <Button variant="outlined" startIcon={<PhotoLibraryRounded />} onClick={source.choose}>
          {t('recognition.choose')}
        </Button>
      </Stack>
      <Disclosure label={t('recognition.camera.privacy')} open={false}>
        <Typography variant="body2" color="text.secondary">
          {t(photoTexts[purpose].privacy)}
        </Typography>
      </Disclosure>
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
