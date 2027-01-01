import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import MapRounded from '@mui/icons-material/MapRounded';
import SignpostRounded from '@mui/icons-material/SignpostRounded';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { NameDialog } from '../screens/NameDialog';
import { RefusedChanges } from './RefusedChanges';
import { storeAislesHash, storeMapHash } from './route';
import { SectionList } from './SectionList';
import { starterSections } from './starterSections';
import type { SyncedStores } from './SyncedStores';
import { maxSectionNameLength, maxSections, type Section, type StoreRejectReason, type StoreView } from './types';

/** Why a section cannot have this name here and now. */
function sectionProblem({ t }: Texts, reason: StoreRejectReason, name: string): string {
  switch (reason) {
    case 'name_taken':
      return t('stores.section.nameTaken', { name });
    case 'store_full':
      return t('stores.section.full', { max: maxSections });
    case 'not_found':
      return t('stores.refused.sectionGone', { name });
    default:
      return t('edit.nameRefused');
  }
}

function AddSectionForm({ onAdd }: { readonly onAdd: (name: string) => Promise<StoreRejectReason | null> }) {
  const texts = useTexts();
  const { t } = texts;
  const [name, setName] = useState('');
  const [error, setError] = useState<{ readonly reason: StoreRejectReason; readonly name: string } | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === '') {
      return;
    }
    const reason = await onAdd(trimmed);
    if (reason === null) {
      setName('');
    } else {
      setError({ reason, name: trimmed });
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <TextField
        fullWidth
        size="small"
        label={t('stores.section.new')}
        autoComplete="off"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        error={error !== null}
        helperText={error === null ? undefined : sectionProblem(texts, error.reason, error.name)}
        slotProps={{
          htmlInput: { maxLength: maxSectionNameLength },
          input: {
            endAdornment: (
              <InputAdornment position="end">
                <IconButton type="submit" edge="end" aria-label={t('add.submit')} disabled={name.trim() === ''}>
                  <AddRounded />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
    </form>
  );
}

function StarterSet({ onAdd }: { readonly onAdd: (names: readonly string[]) => void }) {
  const { t } = useTexts();
  const names = starterSections.map((key) => t(key));
  return (
    <Paper variant="outlined" component="section" aria-labelledby="starter-title" sx={{ p: 2 }}>
      <Typography id="starter-title" variant="subtitle1" component="h2">
        {t('stores.starter.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('stores.starter.text')}
      </Typography>
      <Box component="ol" sx={{ pl: 3, my: 1 }}>
        {names.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </Box>
      <Button variant="contained" onClick={() => onAdd(names)}>
        {t('stores.starter.add')}
      </Button>
    </Paper>
  );
}

interface StoreScreenProps {
  readonly stores: SyncedStores;
  readonly store: StoreView;
}

/** One store: its sections in walking order. */
export function StoreScreen({ stores, store }: StoreScreenProps) {
  const texts = useTexts();
  const { t } = texts;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  // Null when another device has removed the section meanwhile: its dialog closes.
  const find = (id: string | null): Section | undefined => store.sections.find((section) => section.id === id);
  const editing = find(editingId);
  const removing = find(removingId);

  const add = async (name: string): Promise<StoreRejectReason | null> => {
    const result = await stores.addSection(store.id, name);
    return result.status === 'rejected' ? result.reason : null;
  };
  const losing = removing === undefined ? 0 : store.placements.filter((x) => x.sectionId === removing.id).length;

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {store.gone && <Alert severity="warning">{t('stores.gone')}</Alert>}
      <RefusedChanges stores={stores} store={store} />
      {store.sections.length === 0 ? (
        <>
          <Typography color="text.secondary">{t('stores.sections.none')}</Typography>
          <StarterSet onAdd={(names) => void stores.addSections(store.id, names)} />
        </>
      ) : (
        <>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button component="a" variant="contained" href={storeAislesHash(store.id)} startIcon={<SignpostRounded />}>
              {t('stores.aisles.open')}
            </Button>
            <Button component="a" href={storeMapHash(store.id)} startIcon={<MapRounded />}>
              {t('stores.map.open')}
            </Button>
          </Box>
          <Typography variant="body2" color="text.secondary">
            {t('stores.sections.order')}
          </Typography>
          <SectionList
            label={t('stores.sections')}
            sections={store.sections}
            onMove={(sectionId, before) =>
              stores.change(store.id, ({ sections }) => {
                const beforeSectionId = before(sections.map((section) => section.id));
                return { type: 'moveSection', sectionId, ...(beforeSectionId !== undefined && { beforeSectionId }) };
              })
            }
            onEdit={(section) => setEditingId(section.id)}
          />
        </>
      )}
      <AddSectionForm onAdd={add} />

      {editing !== undefined && (
        <NameDialog
          key={editing.id}
          title={t('stores.section.edit')}
          submitLabel={t('edit.save')}
          initialName={editing.name}
          maxLength={maxSectionNameLength}
          onSubmit={async (name) => {
            const result = await stores.change(store.id, { type: 'renameSection', sectionId: editing.id, name });
            return result.status === 'rejected' ? sectionProblem(texts, result.reason, name) : null;
          }}
          onClose={() => setEditingId(null)}
          removeLabel={t('stores.section.remove')}
          onRemove={() => {
            setRemovingId(editing.id);
            setEditingId(null);
          }}
        />
      )}
      {removing !== undefined && (
        <ConfirmDialog
          title={t('stores.section.removeTitle', { name: removing.name })}
          lines={[losing === 0 ? t('stores.section.losesNone') : t('stores.section.loses', { count: losing })]}
          confirmLabel={t('edit.remove')}
          onConfirm={() => {
            void stores.change(store.id, { type: 'removeSection', sectionId: removing.id });
            setRemovingId(null);
          }}
          onClose={() => setRemovingId(null)}
        />
      )}
    </Stack>
  );
}
