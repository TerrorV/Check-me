import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import { ConfirmDialog } from './ConfirmDialog';
import { NameDialog } from './NameDialog';
import { SectionList } from './SectionList';
import { starterSections } from './starterSections';
import type { SyncedStores } from './SyncedStores';
import { maxSectionNameLength, maxSections, type RefusedChange, type Section, type StoreRejectReason, type StoreView } from './types';

function refusedText({ t }: Texts, { type, name = '', reason }: RefusedChange): string {
  if (type === 'moveSection' && reason === 'not_found') {
    return t('stores.refused.move');
  }
  switch (reason) {
    case 'name_taken':
      return t('stores.refused.nameTaken', { name });
    case 'not_found':
      return t('stores.refused.sectionGone', { name });
    case 'store_full':
      return t('stores.refused.full', { name, max: maxSections });
    default:
      return t('stores.refused.other');
  }
}

/** Why a section cannot have this name here and now. */
function sectionProblem({ t }: Texts, reason: StoreRejectReason, name: string): string {
  switch (reason) {
    case 'name_taken':
      return t('stores.section.nameTaken', { name });
    case 'store_full':
      return t('stores.section.full', { max: maxSections });
    case 'not_found':
      return t('stores.refused.sectionGone', { name });
    case 'invalid_name':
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

  if (store.state === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('stores.opening')} />
      </Box>
    );
  }
  if (store.state !== 'ready') {
    return (
      <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
        <Alert severity="warning">{t(store.state === 'unknown' ? 'stores.unknown' : 'stores.unreachable')}</Alert>
        <Button onClick={() => void stores.refresh()}>{t('stores.tryAgain')}</Button>
      </Stack>
    );
  }

  const add = async (name: string): Promise<StoreRejectReason | null> => {
    const result = await stores.addSection(store.id, name);
    return result.status === 'rejected' ? result.reason : null;
  };
  const losing = removing === undefined ? 0 : store.placements.filter((x) => x.sectionId === removing.id).length;

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {store.gone && <Alert severity="warning">{t('stores.gone')}</Alert>}
      {store.refused.length > 0 && (
        <Alert severity="warning" onClose={() => void stores.dismissRefused(store.id)}>
          <AlertTitle>{t('stores.refused.title')}</AlertTitle>
          {store.refused.map((change) => (
            <div key={change.opId}>{refusedText(texts, change)}</div>
          ))}
        </Alert>
      )}
      {store.sections.length === 0 ? (
        <>
          <Typography color="text.secondary">{t('stores.sections.none')}</Typography>
          <StarterSet onAdd={(names) => void stores.addSections(store.id, names)} />
        </>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary">
            {t('stores.sections.order')}
          </Typography>
          <SectionList
            sections={store.sections}
            onMove={(sectionId, beforeSectionId) =>
              void stores.change(store.id, {
                type: 'moveSection',
                sectionId,
                ...(beforeSectionId !== undefined && { beforeSectionId }),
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
