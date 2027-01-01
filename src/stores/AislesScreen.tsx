import { useId, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import CheckBoxOutlineBlankRounded from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import CheckBoxRounded from '@mui/icons-material/CheckBoxRounded';
import DirectionsWalkRounded from '@mui/icons-material/DirectionsWalkRounded';
import RemoveRounded from '@mui/icons-material/RemoveRounded';
import { useTexts } from '../i18n/context';
import { corridorsOf, followsAisles, goesUp, highestAisle, maxAisle, moveInAisle, walkChanges } from './aisles';
import { AisleSign } from './AisleSign';
import { Corridors } from './Corridors';
import { RefusedChanges } from './RefusedChanges';
import { storeHash } from './route';
import { SectionList } from './SectionList';
import { shelfNameSx, shelfSx } from './shelf';
import { readStoreNotes, writeStoreNotes } from './storeNotes';
import type { SyncedStores } from './SyncedStores';
import type { Section, StoreView } from './types';
import { WalkDialog } from './WalkDialog';

interface AisleCountProps {
  /** 0: nobody has said it yet. */
  readonly count: number;
  /** The highest aisle with a section in it, or 0: there are at least that many. */
  readonly used: number;
  readonly onChange: (count: number) => void;
}

/** How many aisles there are: typed, or one more or less by a tap. */
function AisleCount({ count, used, onChange }: AisleCountProps) {
  const { t } = useTexts();
  /** What is being typed; null: nothing, the field shows the count. */
  const [text, setText] = useState<string | null>(null);
  /**
   * What was asked for last and cannot be: no number of aisles, or fewer than there are sections for. It stays until the
   * next try: gone with the focus, it would move what is below it away from under the finger that taps there.
   */
  const [refused, setRefused] = useState<{ readonly used: number } | 'range' | null>(null);
  const least = Math.max(1, used);
  const problem =
    refused === 'range'
      ? t('stores.map.size.range', { min: 1, max: maxAisle })
      : refused !== null && refused.used === used
        ? t('stores.aisles.inUse', { aisle: used })
        : undefined;
  /** Takes a number of aisles, or says why not. */
  const ask = (next: number): void => {
    const isNumber = next >= 1 && next <= maxAisle;
    setRefused(!isNumber ? 'range' : next < least ? { used } : null);
    if (isNumber && next >= least) {
      onChange(next);
    }
  };

  const step = (by: 1 | -1) => {
    const next = count + by;
    const atEnd = next > maxAisle || next < 1;
    return (
      <IconButton
        aria-label={t(by === 1 ? 'stores.aisles.more' : 'stores.aisles.fewer')}
        // Not `disabled`: the button would lose the keyboard focus at the end.
        aria-disabled={atEnd}
        onClick={() => {
          if (!atEnd) {
            setText(null);
            ask(next);
          }
        }}
        sx={atEnd ? { opacity: 0.35 } : undefined}
      >
        {by === 1 ? <AddRounded /> : <RemoveRounded />}
      </IconButton>
    );
  };

  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
      <TextField
        size="small"
        label={t('stores.aisles.count')}
        autoComplete="off"
        value={text ?? (count === 0 ? '' : String(count))}
        onChange={(e) => {
          const value = e.target.value;
          setText(value);
          if (value.trim() === '') {
            setRefused(null);
          } else {
            ask(/^\s*\d+\s*$/.test(value) ? Number(value) : NaN);
          }
        }}
        onBlur={() => setText(null)}
        error={problem !== undefined}
        helperText={problem}
        slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 2 }, formHelperText: { role: 'alert' } }}
        sx={{ flexGrow: 1, maxWidth: 280 }}
      />
      {step(-1)}
      {step(1)}
    </Box>
  );
}

interface AislesEditorProps {
  readonly stores: SyncedStores;
  readonly store: StoreView;
}

function AislesEditor({ stores, store }: AislesEditorProps) {
  const { t, formatList, formatNumber } = useTexts();
  const id = useId();
  const { sections } = store;
  const used = highestAisle(sections);
  const [said, setSaid] = useState(() => readStoreNotes(store.id).aisles ?? 0);
  // Another device may have put a section into a higher one.
  const count = Math.max(said, used);
  const [pickedAisle, setPickedAisle] = useState(1);
  const aisle = Math.min(pickedAisle, count);
  const [walking, setWalking] = useState(false);
  const corridors = useMemo(() => corridorsOf(sections, count), [sections, count]);
  const inAisle = sections.filter((section) => section.aisle === aisle);
  const outside = sections.filter((section) => section.aisle === undefined);

  const setCount = (next: number): void => {
    setSaid(next);
    writeStoreNotes(store.id, { aisles: next });
  };

  /** Puts a section into the aisle, or takes it out. What is above may grow or shrink, but the row stays under the finger. */
  const toggle = async (section: Section, row: HTMLElement): Promise<void> => {
    const before = row.getBoundingClientRect().top;
    await stores.change(store.id, (now) => {
      const isIn = now.sections.find((x) => x.id === section.id)?.aisle === aisle;
      return { type: 'setAisle', sectionId: section.id, ...(!isIn && { aisle }) };
    });
    flushSync(() => {}); // the stores have the change; now the page has it too
    const moved = row.getBoundingClientRect().top - before;
    if (moved !== 0) {
      window.scrollBy(0, moved);
    }
  };

  return (
    // Without the browser's own scroll anchoring, which would move the page a second time.
    <Stack spacing={2} sx={{ overflowAnchor: 'none' }}>
      <Typography variant="body2" color="text.secondary">
        {t('stores.aisles.text')}
      </Typography>
      <AisleCount count={count} used={used} onChange={setCount} />
      {count > 0 && (
        <>
          <div>
            <Corridors
              label={t('stores.aisles.map')}
              corridors={corridors}
              current={aisle}
              onPick={setPickedAisle}
              drawSection={({ name }, index) => (
                <Box sx={{ ...shelfSx, borderColor: 'text.secondary', bgcolor: 'background.paper' }}>
                  <Box component="span" sx={shelfNameSx}>
                    <strong>{formatNumber(index + 1)}</strong> {name}
                  </Box>
                </Box>
              )}
            />
            {outside.length > 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                {t('stores.aisles.outside', { names: formatList(outside.map(({ name }) => name)) })}
              </Typography>
            )}
          </div>
          {used > 0 &&
            (followsAisles(sections) ? (
              <Typography variant="body2">{t('stores.aisles.walked')}</Typography>
            ) : (
              <Button variant="contained" startIcon={<DirectionsWalkRounded />} onClick={() => setWalking(true)} sx={{ alignSelf: 'flex-start' }}>
                {t('stores.aisles.walk')}
              </Button>
            ))}
          <section aria-labelledby={`${id}-which`}>
            <Typography id={`${id}-which`} variant="subtitle1" component="h2">
              {t('stores.aisles.which', { aisle })}
            </Typography>
            <List aria-labelledby={`${id}-which`} disablePadding>
              {sections.map((section) => {
                const isIn = section.aisle === aisle;
                return (
                  <ListItem key={section.id} disablePadding>
                    <ListItemButton
                      role="checkbox"
                      aria-checked={isIn}
                      onClick={(e) => void toggle(section, e.currentTarget)}
                      sx={{ px: 1, gap: 1.5 }}
                    >
                      {isIn ? <CheckBoxRounded color="primary" /> : <CheckBoxOutlineBlankRounded color="action" />}
                      <ListItemText primary={section.name} sx={{ overflowWrap: 'anywhere' }} />
                      {section.aisle !== undefined && !isIn && <AisleSign aisle={section.aisle} />}
                    </ListItemButton>
                  </ListItem>
                );
              })}
            </List>
          </section>
          {inAisle.length > 0 && (
            <section aria-labelledby={`${id}-order`}>
              <Typography id={`${id}-order`} variant="subtitle1" component="h2">
                {t('stores.aisles.order', { aisle })}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t(goesUp(aisle) ? 'stores.aisles.up' : 'stores.aisles.down')}
              </Typography>
              <SectionList
                key={aisle}
                label={t('stores.aisles.order', { aisle })}
                sections={inAisle}
                onMove={(sectionId, before) =>
                  stores.change(store.id, (now) =>
                    moveInAisle(now.sections, sectionId, before(now.sections.filter((section) => section.aisle === aisle).map((section) => section.id))),
                  )
                }
              />
            </section>
          )}
        </>
      )}
      {walking && (
        <WalkDialog
          sections={sections}
          onConfirm={() => {
            void stores.changeAll(store.id, (now) => walkChanges(now.sections));
            setWalking(false);
          }}
          onClose={() => setWalking(false)}
        />
      )}
    </Stack>
  );
}

/** Lays out a store by its aisles: how many there are, and what is in each. The map of them draws itself. */
export function AislesScreen({ stores, store }: AislesEditorProps) {
  const { t } = useTexts();
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {store.gone && <Alert severity="warning">{t('stores.gone')}</Alert>}
      <RefusedChanges stores={stores} store={store} />
      {store.sections.length === 0 ? (
        <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
          <Typography color="text.secondary">{t('stores.sections.none')}</Typography>
          <Button component="a" href={storeHash(store.id)}>
            {t('stores.place.addSections')}
          </Button>
        </Stack>
      ) : (
        <AislesEditor stores={stores} store={store} />
      )}
    </Stack>
  );
}
