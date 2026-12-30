import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import ZoomInRounded from '@mui/icons-material/ZoomInRounded';
import ZoomOutRounded from '@mui/icons-material/ZoomOutRounded';
import { useTexts } from '../i18n/context';
import type { PhotoBox } from '../inventory/client';
import { numberText, placeWords, toMarks, type MarkedPlace, type ShelfFind, type ShelfMark } from './shelf';

/** How large the photo can be shown; at 1 all of it is in sight. */
const zooms = [1, 2, 4] as const;
/** The part of the screen's height it takes at most. */
const maxHeight = '45vh';

interface MarkProps {
  readonly mark: ShelfMark;
  readonly marks: readonly ShelfMark[];
  readonly finds: readonly ShelfFind[];
  readonly nameOf: (find: ShelfFind) => string;
  readonly isTicked: (find: ShelfFind) => boolean;
  readonly isSelected: boolean;
  readonly onSelect: (place: MarkedPlace) => void;
}

/** A frame around a product with its number, and for an item with a picture whether it is that pack. The colours are fixed: it has to stand out from any photo, in light and dark. */
function Mark({ mark: { box, places }, marks, finds, nameOf, isTicked, isSelected, onSelect }: MarkProps) {
  const { t } = useTexts();
  const marked = finds.filter(({ number }) => places.some((x) => x.number === number));
  const isSure = marked.some((find) => find.isSure);
  const isDone = marked.every(isTicked);
  const isSame = marked.some((find) => find.pack === 'same');
  const hasWords = marked.some((find) => find.pack !== null);
  const words = hasWords ? placeWords(box, marks.map((mark) => mark.box)) : null;
  const isLeft = words?.isLeft ?? box.x1 <= 0.75;
  const border = isSame ? 6 : isSelected ? 5 : 3;
  const width = box.x2 - box.x1;
  const height = box.y2 - box.y1;
  const name = marked
    .map((find) => {
      const place = places.find((x) => x.number === find.number)?.place ?? 0;
      return [
        t('recognition.shelf.mark', {
          number: find.number,
          name: find.pack === 'other' ? t('recognition.shelf.mark.other', { name: nameOf(find) }) : nameOf(find),
        }),
        ...(find.pack === 'same' ? [t('recognition.shelf.mark.same')] : []),
        ...(find.boxes.length > 1 ? [t('recognition.shelf.mark.place', { place: place + 1, count: find.boxes.length })] : []),
        ...(find.isSure ? [] : [t('recognition.shelf.mark.unsure')]),
        ...(isTicked(find) ? [t('recognition.shelf.mark.ticked')] : []),
      ].join(', ');
    })
    .join('; ');
  return (
    <ButtonBase
      aria-label={name}
      aria-pressed={isSelected}
      data-mark={marked.map(({ number }) => number).join(' ')}
      onClick={() => onSelect(places[0])}
      sx={{
        position: 'absolute',
        // A small one lies on top of a large one, so that both can be tapped.
        zIndex: isSelected ? 101 : 100 - Math.round(width * height * 100),
        boxSizing: 'border-box',
        // The very pack has a double frame with round corners: it stands out without its colour too.
        border: `${border}px solid ${isSelected ? '#ffeb3b' : '#fff'}`,
        borderStyle: !isSure ? 'dashed' : isSame ? 'double' : 'solid',
        borderRadius: isSame ? '16px' : '6px',
        boxShadow: '0 0 0 2px #000, inset 0 0 0 1px #000',
        backgroundColor: isSelected ? 'rgba(255, 235, 59, 0.25)' : 'transparent',
        opacity: isDone && !isSelected ? 0.65 : 1,
        '&.Mui-focusVisible': { outline: '3px solid #ffeb3b', outlineOffset: '3px' },
      }}
      style={{ left: `${box.x1 * 100}%`, top: `${box.y1 * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` }}
    >
      {/* As large as the mark with its border, so that a width can be given in parts of the photo. */}
      <Box component="span" sx={{ position: 'absolute' }} style={{ inset: -border }}>
        <Box
          component="span"
          sx={{
            position: 'absolute',
            // Outside the frame, not to hide the product, unless that is outside the photo.
            ...(box.y1 > (hasWords ? 0.15 : 0.1) ? { bottom: '100%' } : { top: 0 }),
            ...(isLeft ? { left: 0 } : { right: 0 }),
            minWidth: 24,
            px: 0.5,
            border: '1px solid #fff',
            borderRadius: '6px',
            backgroundColor: '#000',
            color: '#fff',
            fontSize: 14,
            fontWeight: 700,
            lineHeight: '20px',
            whiteSpace: 'nowrap',
            ...(hasWords && { width: 'max-content', fontSize: 12, lineHeight: '16px', textAlign: 'start', whiteSpace: 'normal', overflowWrap: 'anywhere' }),
          }}
          style={words === null ? undefined : { maxWidth: `${(words.room / width) * 100}%` }}
        >
          {hasWords ? (
            marked.map((find) => (
              <Box
                key={find.number}
                component="span"
                sx={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden' }}
              >
                {[
                  numberText(find),
                  ...(isTicked(find) ? ['✓'] : []), // before a long name, whose end can be cut off
                  ...(find.pack === 'same' ? ['★', t('recognition.shelf.mark.same')] : []),
                  ...(find.pack === 'other' ? [t('recognition.shelf.mark.other', { name: nameOf(find) })] : []),
                ].join(' ')}
              </Box>
            ))
          ) : (
            <>
              {marked.map(numberText).join(', ')}
              {isDone && ' ✓'}
            </>
          )}
        </Box>
      </Box>
    </ButtonBase>
  );
}

interface ShelfPhotoProps {
  /** Of the photo that was sent: the places are for that one, whatever the camera had noted about its turn. */
  readonly url: string;
  readonly finds: readonly ShelfFind[];
  readonly nameOf: (find: ShelfFind) => string;
  readonly isTicked: (find: ShelfFind) => boolean;
  /** The place to bring into view; a new object does it again. */
  readonly selected: MarkedPlace | null;
  readonly onSelect: (place: MarkedPlace) => void;
  /** Beside the buttons that make the photo larger and smaller. */
  readonly children: ReactNode;
}

/** The photo of a shelf with a mark on every place where something of the list was found. */
export function ShelfPhoto({ url, finds, nameOf, isTicked, selected, onSelect, children }: ShelfPhotoProps) {
  const { t } = useTexts();
  const frame = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number>(0);
  /** Width by height, known once the photo is there. */
  const [aspect, setAspect] = useState(1);

  /** Scrolls this point of the photo, in fractions of its size, to the middle of the frame. */
  const show = useCallback((x: number, y: number): void => {
    if (frame.current !== null && picture.current !== null) {
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = picture.current;
      frame.current.scrollLeft = offsetLeft + x * offsetWidth - frame.current.clientWidth / 2;
      frame.current.scrollTop = offsetTop + y * offsetHeight - frame.current.clientHeight / 2;
    }
  }, []);
  const showBox = useCallback((box: PhotoBox): void => show((box.x1 + box.x2) / 2, (box.y1 + box.y2) / 2), [show]);
  const marks = toMarks(finds);
  const selectedBox = finds.find(({ number }) => number === selected?.number)?.boxes[selected?.place ?? 0];

  useEffect(() => {
    if (selected !== null && selectedBox !== undefined) {
      showBox(selectedBox);
      frame.current?.scrollIntoView?.({ block: 'nearest' }); // on a low screen it is scrolled away with the names
    }
  }, [selected, selectedBox, showBox]);

  const zoomTo = (next: number): void => {
    if (frame.current === null || picture.current === null) {
      return;
    }
    const { scrollLeft, scrollTop, clientWidth, clientHeight } = frame.current;
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = picture.current;
    const x = (scrollLeft + clientWidth / 2 - offsetLeft) / offsetWidth;
    const y = (scrollTop + clientHeight / 2 - offsetTop) / offsetHeight;
    flushSync(() => setZoom(next));
    if (selectedBox === undefined) {
      show(x, y);
    } else {
      showBox(selectedBox);
    }
  };

  return (
    <Box sx={{ flexShrink: 0 }}>
      <Box
        ref={frame}
        role="group"
        aria-label={t('recognition.shelf.photo')}
        // Larger than its frame it can be scrolled with the keyboard too.
        tabIndex={zoom === 0 ? undefined : 0}
        sx={{ position: 'relative', maxHeight, overflow: zoom === 0 ? 'hidden' : 'auto', backgroundColor: 'action.hover' }}
      >
        <Box
          ref={picture}
          sx={{ position: 'relative', mx: 'auto' }}
          style={{ width: `calc(min(100%, ${maxHeight} * ${aspect}) * ${zooms[zoom]})` }}
        >
          <Box
            component="img"
            src={url}
            alt=""
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
              if (naturalWidth > 0 && naturalHeight > 0) {
                setAspect(naturalWidth / naturalHeight);
              }
            }}
            sx={{ display: 'block', width: '100%' }}
          />
          {marks.map((mark) => (
            <Mark
              key={mark.places.map(({ number, place }) => `${number}.${place}`).join(' ')}
              mark={mark}
              marks={marks}
              finds={finds}
              nameOf={nameOf}
              isTicked={isTicked}
              isSelected={mark.places.some(({ number }) => number === selected?.number)}
              onSelect={onSelect}
            />
          ))}
        </Box>
      </Box>
      <Stack direction="row" sx={{ alignItems: 'center', pl: 3, pr: 1 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>{children}</Box>
        <IconButton aria-label={t('recognition.shelf.smaller')} disabled={zoom === 0} onClick={() => zoomTo(zoom - 1)}>
          <ZoomOutRounded />
        </IconButton>
        <IconButton aria-label={t('recognition.shelf.larger')} disabled={zoom === zooms.length - 1} onClick={() => zoomTo(zoom + 1)}>
          <ZoomInRounded />
        </IconButton>
      </Stack>
    </Box>
  );
}
