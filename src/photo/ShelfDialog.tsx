import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import AddPhotoAlternateRounded from '@mui/icons-material/AddPhotoAlternateRounded';
import CheckBoxOutlineBlankRounded from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import CheckBoxRounded from '@mui/icons-material/CheckBoxRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import { readAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { useBackCloses } from '../navigation/useBackCloses';
import { isRefused } from '../pictures/isRefused';
import { PictureNotice } from '../pictures/PictureNotice';
import { usePictureKeeper, type PictureChange } from '../pictures/usePictureKeeper';
import { formatAmount } from '../screens/amount';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { sameName } from '../store/applyOp';
import { useListStore, useOpenList } from '../store/StoreContext';
import type { Item } from '../store/types';
import { cameraPaper } from './cameraPaper';
import { PhotoCamera } from './PhotoCamera';
import type { Ready } from './readiness';
import { numberText, toFinds, withMargin, type MarkedPlace, type ShelfFind } from './shelf';
import { ShelfPhoto } from './ShelfPhoto';
import { useShelfPictures } from './useShelfPictures';
import { Busy, PhotoButtons, PhotoFields } from './TakePhoto';
import { maxCandidates, usePhotoReader } from './usePhotoReader';
import { usePhotoSource } from './usePhotoSource';

/** What was not found is said in one short line: more names than this are only counted. */
const maxNotSeen = 3;

function describeNotSeen(items: readonly Item[], { t, formatList }: Texts): string {
  const names = items.map((item) => item.name);
  const shown = names.length > maxNotSeen + 1 ? names.slice(0, maxNotSeen) : names;
  const rest = names.length - shown.length;
  return t('recognition.shelf.notSeen', { names: formatList(rest === 0 ? shown : [...shown, t('recognition.shelf.others', { count: rest })]) });
}

interface FindRowProps {
  readonly find: ShelfFind;
  /** As it is on the list now; undefined when it was removed. */
  readonly item: Item | undefined;
  readonly isSelected: boolean;
  readonly onToggle: (item: Item) => void;
  readonly onShow: () => void;
  /** Keeps what the photo shows of it as its picture; undefined where that is not offered. */
  readonly onKeep: (() => void) | undefined;
  readonly isKeeping: boolean;
  /** What became of its picture, once it was kept here. */
  readonly change: PictureChange | null;
}

/** A found item: the box ticks it off on the list, its name shows where it is. */
function FindRow({ find, item, isSelected, onToggle, onShow, onKeep, isKeeping, change }: FindRowProps) {
  const texts = useTexts();
  const { t } = texts;
  const notesId = useId();
  const nameId = useId();
  const row = useRef<HTMLLIElement>(null);
  const name = item?.name ?? find.name;
  const amount = item === undefined ? null : formatAmount(item, texts);
  const isDone = item?.state === 'done';
  const notes = [
    ...(find.pack === 'same' ? [t('recognition.shelf.mark.same')] : []),
    ...(find.pack === 'other' ? [t('recognition.shelf.onlyOther')] : []),
    ...(find.isSure ? [] : [t('recognition.unsure')]),
    ...(find.seen === null || sameName(find.seen, name) ? [] : [t('recognition.seen', { seen: find.seen })]),
    ...(find.boxes.length > 1 ? [t('recognition.shelf.marks', { count: find.boxes.length })] : []),
    ...(item === undefined ? [t('recognition.notOnList')] : []),
  ];
  const canKeep = onKeep !== undefined;
  const news = change?.state;
  useEffect(() => {
    // It may have been tapped on the photo, or has got something more below its name.
    if (isSelected || canKeep || news !== undefined) {
      row.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [isSelected, canKeep, news]);
  return (
    <Box ref={row} component="li" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }}>
      <IconButton
        role="checkbox"
        aria-checked={isDone}
        aria-label={name}
        aria-describedby={notesId}
        disabled={item === undefined}
        onClick={() => item !== undefined && onToggle(item)}
        sx={{ p: 1.5 }}
      >
        {isDone ? <CheckBoxRounded color="primary" /> : <CheckBoxOutlineBlankRounded />}
      </IconButton>
      <ListItemButton
        selected={isSelected}
        aria-label={t('recognition.shelf.show', { number: find.number, name })}
        aria-describedby={notesId}
        aria-pressed={isSelected}
        onClick={onShow}
        sx={{ pl: 0.5, pr: 1, gap: 1.5, flexBasis: 0, minWidth: 0 }}
      >
        <Box
          component="span"
          sx={{ flexShrink: 0, minWidth: 28, px: 0.5, borderRadius: '6px', backgroundColor: '#000', color: '#fff', border: '1px solid #fff', fontWeight: 700, textAlign: 'center' }}
        >
          {numberText(find)}
          {find.pack === 'same' && ' ★'}
        </Box>
        <ListItemText
          primary={amount === null ? name : `${name} · ${amount}`}
          secondary={
            <Box id={notesId} component="span">
              {notes.map((note) => (
                <Box key={note} component="span" sx={{ display: 'block' }}>
                  {note}
                </Box>
              ))}
            </Box>
          }
          sx={{ overflowWrap: 'anywhere' }}
          slotProps={{ primary: { id: nameId, ...(isDone && { sx: { textDecoration: 'line-through', color: 'text.secondary' } }) } }}
        />
      </ListItemButton>
      {(canKeep || change !== null) && (
        <Box sx={{ width: '100%', pl: 6, pr: 1, pb: 1 }}>
          {change !== null && <PictureNotice change={change} />}
          {canKeep && (
            <Button size="small" startIcon={<AddPhotoAlternateRounded />} disabled={isKeeping} aria-describedby={nameId} onClick={onKeep} sx={{ textTransform: 'none' }}>
              {t('recognition.shelf.keep')}
            </Button>
          )}
        </Box>
      )}
    </Box>
  );
}

/** What the last photo shows. */
interface Shown {
  readonly url: string;
  /** The same photo as the camera had it, which has more pixels for a picture of a part of it. */
  readonly original: Blob;
  readonly finds: readonly ShelfFind[];
  readonly asked: readonly Item[];
}

interface ShelfDialogProps {
  /** Nothing is missing for a photo. */
  readonly ready: Ready;
  /** Leads to where the owner of a household enters a key of their own; undefined for anyone else. */
  readonly onOwnKey?: () => void;
  readonly onClose: () => void;
}

const nothingMissing = (): void => undefined;

/**
 * Finds what is still to get on a photo of a shelf (PLAN.md D27): every place that was found has a numbered mark. It ticks
 * nothing by itself; the user does, when a thing is in the cart. The photo is in memory while the dialog is open.
 */
export function ShelfDialog({ ready, onOwnKey, onClose }: ShelfDialogProps) {
  const store = useListStore();
  const texts = useTexts();
  const { t } = texts;
  const titleId = useId();
  const isPhone = useMediaQuery(useTheme().breakpoints.down('sm'));
  const list = useOpenList();
  const items = list?.items ?? [];
  const outstanding = items.filter((item) => item.state === 'outstanding');
  const [isLost] = useState(() => readAwaitedPicture()?.mode === 'shelf');
  const [shown, setShown] = useState<Shown | null>(null);
  const [selected, setSelected] = useState<MarkedPlace | null>(null);
  /** The dialog was to close with something found that is not ticked yet. */
  const [asking, setAsking] = useState(false);

  const photoUrl = useRef<string | null>(null);
  const forgetPhoto = useCallback((): void => {
    if (photoUrl.current !== null) {
      URL.revokeObjectURL(photoUrl.current);
      photoUrl.current = null;
    }
  }, []);
  useEffect(() => forgetPhoto, [forgetPhoto]);

  const pictures = usePictureKeeper(list?.id ?? '');
  const picturesOf = useShelfPictures(ready.takesPictures ? outstanding : null);
  const reader = usePhotoReader({
    ready,
    isLost,
    canEnterKey: onOwnKey !== undefined,
    picturesOf: ready.takesPictures ? picturesOf : undefined,
    onRead: ({ photo, original, recognition, asked }) => {
      forgetPhoto();
      photoUrl.current = URL.createObjectURL(photo);
      setShown({ url: photoUrl.current, original, finds: toFinds(recognition, asked), asked });
      setSelected(null);
      pictures.leave(true); // what was said about a picture was about the last photo
    },
  });
  const { step } = reader;
  const isNothingLeft = outstanding.length === 0;
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const source = usePhotoSource({ reader, camera, files, hasUse: !isNothingLeft, readiness: 'ready', onMissing: nothingMissing });
  const { isAiming } = source;

  const result = step.kind === 'read' ? shown : null;
  const finds = result?.finds ?? [];
  const itemOf = ({ itemId }: ShelfFind): Item | undefined => items.find((item) => item.id === itemId);
  const notSeen = (result?.asked ?? []).flatMap(({ id }) =>
    finds.some((find) => find.itemId === id) ? [] : (outstanding.find((item) => item.id === id) ?? []),
  );
  const isChoosing = step.kind === 'choose' || (step.kind === 'read' && finds.length === 0);

  /** There is something to go back to from the camera. */
  const isAnother = step.kind === 'read' || (step.kind === 'choose' && step.error !== undefined);

  const mayLose = step.kind === 'busy' || (step.kind === 'choose' && step.again === true) || finds.some((find) => itemOf(find)?.state === 'outstanding');
  /** For Escape or Back, which is easily made by mistake when a large photo is moved. */
  const mayClose = (): boolean => {
    if (isAiming && isAnother) {
      source.leave();
      return false;
    }
    if (asking || mayLose) {
      setAsking(!asking);
      return false;
    }
    return true;
  };
  const close = useBackCloses(mayClose, onClose);
  const leave = (): void => {
    if (mayClose()) {
      close(onClose);
    }
  };

  /** With several marks a second tap on the name goes on to the next one. */
  const showNext = ({ number, boxes }: ShelfFind): void =>
    setSelected((now) => ({ number, place: now?.number === number ? (now.place + 1) % boxes.length : 0 }));

  /** For what is in the cart now and has no picture yet, so that the next photo of a shelf finds the very pack (PLAN.md D34). */
  const keepPicture = (find: ShelfFind): (() => void) | undefined => {
    const item = itemOf(find);
    if (!ready.takesPictures || result === null || item?.state !== 'done' || item.picture !== undefined) {
      return undefined;
    }
    const place = selected?.number === find.number ? selected.place : 0;
    return () => void pictures.cut(item, result.original, withMargin(find.boxes[place]));
  };
  /** That it was kept is not said when the server has refused it: the list says so. */
  const changeOf = ({ itemId }: ShelfFind): PictureChange | null =>
    pictures.change?.itemId !== itemId || (list !== null && pictures.change.state === 'kept' && isRefused(list, itemId)) ? null : pictures.change;

  return (
    <Dialog
      open
      onClose={(_, reason) => {
        // A tap beside the dialog happens by mistake: with a photo at hand it does nothing.
        if (reason !== 'backdropClick' || isChoosing) {
          leave();
        }
      }}
      fullWidth
      fullScreen={isAiming || (isPhone && finds.length > 0)}
      maxWidth="sm"
      aria-labelledby={titleId}
      slotProps={{ paper: { sx: isAiming ? cameraPaper : undefined } }}
    >
      {isAiming ? (
        <PhotoCamera
          purpose="shelf"
          titleId={titleId}
          readiness="ready"
          isWaiting={false}
          onMissing={nothingMissing}
          onPhoto={(photo) => void source.pick(photo)}
          onChoose={source.choose}
          onProblem={source.fail}
          onClose={leave}
        />
      ) : (
        <DialogTitle id={titleId} sx={finds.length > 0 ? { py: 1 } : undefined}>
          {t('recognition.shelf.open')}
        </DialogTitle>
      )}
      {/* In every step, so that a screen reader says what changes. */}
      <Box aria-live="polite" sx={{ flexShrink: 0, px: 3 }}>
        {step.kind === 'busy' && (
          <Busy
            text={
              step.doing === 'shrinking'
                ? t('recognition.shrinking')
                : t('recognition.shelf.looking', { count: Math.min(outstanding.length, maxCandidates) })
            }
          />
        )}
        {!isAiming && finds.length > 0 && (
          <Typography sx={{ pb: 1 }}>
            {finds.every((find) => find.pack === 'other') ? t('recognition.shelf.foundOther') : t('recognition.shelf.found', { count: finds.length })}
          </Typography>
        )}
      </Box>
      {isAiming ? null : result !== null && finds.length > 0 ? (
        <Box
          sx={{
            ...{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 },
            // No room for a photo that stays while the names are scrolled, such as on a phone held sideways.
            '@media (max-height: 559px)': { display: 'block', overflowY: 'auto' },
          }}
        >
          <ShelfPhoto
            url={result.url}
            finds={finds}
            nameOf={(find) => itemOf(find)?.name ?? find.name}
            isTicked={(find) => itemOf(find)?.state === 'done'}
            selected={selected}
            onSelect={setSelected}
          >
            <Typography variant="body2" color="text.secondary">
              {t('recognition.shelf.maybeMore')}
            </Typography>
          </ShelfPhoto>
          <Box sx={{ overflowY: 'auto', minHeight: 0, px: { xs: 0, sm: 2 }, '@media (max-height: 559px)': { overflowY: 'visible' } }}>
            <List disablePadding aria-label={t('recognition.shelf.list')}>
              {finds.map((find) => (
                <FindRow
                  key={find.number}
                  find={find}
                  item={itemOf(find)}
                  isSelected={find.number === selected?.number}
                  onToggle={(item) => void store.setState(item.id, item.state === 'done' ? 'outstanding' : 'done')}
                  onShow={() => showNext(find)}
                  onKeep={keepPicture(find)}
                  isKeeping={pictures.busy}
                  change={changeOf(find)}
                />
              ))}
            </List>
            <Stack spacing={1} sx={{ px: { xs: 3, sm: 1 }, py: 1 }}>
              {notSeen.length > 0 && <Typography sx={{ overflowWrap: 'anywhere' }}>{describeNotSeen(notSeen, texts)}</Typography>}
              {isNothingLeft && <Alert severity="success">{t('list.empty')}</Alert>}
            </Stack>
          </Box>
        </Box>
      ) : (
        isChoosing && (
          <DialogContent>
            {isNothingLeft ? (
              <Stack spacing={2}>
                {step.kind === 'choose' && step.error !== undefined && <ProblemAlert problem={step.error} />}
                <Alert severity="info">{t('recognition.shelf.nothingLeft')}</Alert>
              </Stack>
            ) : (
              <PhotoButtons
                purpose="shelf"
                reader={reader}
                source={source}
                nothing={result === null ? undefined : t('recognition.shelf.nothing')}
                onOwnKey={onOwnKey && (() => close(onOwnKey))}
              />
            )}
          </DialogContent>
        )
      )}
      <PhotoFields camera={camera} files={files} onPicked={source.pick} onShown={source.start} />
      {!isAiming && (
        <DialogActions>
          <Button onClick={() => close(onClose)}>{t(step.kind === 'busy' ? 'common.cancel' : 'recognition.close')}</Button>
          {finds.length > 0 && !isNothingLeft && (
            <Button variant="contained" startIcon={<PhotoCameraRounded />} onClick={source.take}>
              {t('recognition.another')}
            </Button>
          )}
        </DialogActions>
      )}
      {asking && (
        <ConfirmDialog
          title={t('recognition.discard.title')}
          lines={[t('recognition.shelf.discard')]}
          confirmLabel={t('recognition.discard')}
          onConfirm={() => close(onClose)}
          onClose={() => setAsking(false)}
        />
      )}
    </Dialog>
  );
}
