import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import ImageRounded from '@mui/icons-material/ImageRounded';
import { useTexts } from '../i18n/context';
import { PictureDialog } from './PictureDialog';
import { usePicture } from './usePicture';

interface ItemPictureProps {
  readonly name: string;
  readonly pictureId: string;
}

/** The picture of an item, small; a tap shows it large. It is loaded once its row comes near the screen. */
export function ItemPicture({ name, pictureId }: ItemPictureProps) {
  const { t } = useTexts();
  const button = useRef<HTMLButtonElement>(null);
  const [isNear, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  const [open, setOpen] = useState(false);
  const view = usePicture(isNear ? pictureId : null);

  useEffect(() => {
    if (isNear || button.current === null) {
      return;
    }
    const observer = new IntersectionObserver((entries) => setNear(entries.some((entry) => entry.isIntersecting)), { rootMargin: '200px' });
    observer.observe(button.current);
    return () => observer.disconnect();
  }, [isNear]);

  if (view.state === 'missing' && !open) {
    return null; // replaced or removed on another device a moment ago
  }
  return (
    <>
      <IconButton ref={button} aria-label={t('picture.show', { name })} onClick={() => setOpen(true)} sx={{ p: 0.5 }}>
        {view.state === 'ready' ? (
          <Box component="img" src={view.url} alt="" sx={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 1 }} />
        ) : (
          <ImageRounded sx={{ width: 32, height: 32, p: 0.5 }} />
        )}
      </IconButton>
      {open && <PictureDialog name={name} view={view} onClose={() => setOpen(false)} />}
    </>
  );
}
