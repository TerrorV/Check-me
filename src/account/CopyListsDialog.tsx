import { useId, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { listHash } from '../routing/shareLink';
import { newId } from '../store/newId';
import type { AccountSession, LooseDocument } from './AccountSession';
import { copyIncomplete, documentEnded, householdsOf, maxAccountNameLength, maxDocumentNameLength, type AccountFailure, type Me } from './api';
import { describeItems } from './describeDocument';
import { describeAccountFailure } from './failures';
import { documentsHash } from './route';
import { useAccount } from './useAccount';

interface CopyFormProps {
  readonly account: AccountSession;
  readonly me: Me;
  readonly lists: readonly LooseDocument[];
}

/** It is about this one list; the others can still be copied. */
function isAboutTheList({ code }: AccountFailure): boolean {
  return code === 'other_party' || code === documentEnded.code || code === copyIncomplete.code;
}

function CopyForm({ account, me, lists }: CopyFormProps) {
  const texts = useTexts();
  const { t } = texts;
  const { household } = useAccount(account);
  const id = useId();
  /** The household that is made for someone who has none: the same for every try. */
  const [newHouseholdId] = useState(newId);
  const [householdName, setHouseholdName] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [names, setNames] = useState<Readonly<Record<string, string>>>({});
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  /** What is wrong with a list, by its ID. */
  const [problems, setProblems] = useState<Readonly<Record<string, string>>>({});
  const [householdProblem, setHouseholdProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parties = householdsOf(me);
  const target = parties.find((party) => party.id === chosen) ?? household;
  // Such a list has no name. What is on it tells the user which one it is, and does for a name.
  const nameOf = (list: LooseDocument): string => names[list.id] ?? describeItems(list.items, texts).slice(0, maxDocumentNameLength).trim();

  const copy = async (): Promise<void> => {
    const wanted = lists.filter((list) => !left.has(list.id));
    const unnamed = wanted.filter((list) => nameOf(list).trim() === '');
    const needsName = target === null && householdName.trim() === '';
    setProblems(Object.fromEntries(unnamed.map((list) => [list.id, t('common.nameMissing')])));
    setHouseholdProblem(needsName ? t('common.nameMissing') : null);
    setProblem(wanted.length === 0 ? t('copy.none') : null);
    if (wanted.length === 0 || unnamed.length > 0 || needsName) {
      return;
    }
    const householdId = target?.id ?? newHouseholdId;
    if (target === null) {
      const failure = await account.createHousehold(householdId, householdName.trim());
      if (failure !== null) {
        setProblem(describeAccountFailure(failure, texts));
        return;
      }
    }
    const copied: string[] = [];
    let isComplete = true;
    for (const list of wanted) {
      if (!account.getState().offersCopy) {
        return; // the user closed it, or signed out
      }
      const failure = await account.copyList(householdId, list.id, nameOf(list).trim());
      if (failure === null) {
        copied.push(list.id);
        continue;
      }
      isComplete = false;
      const text = describeAccountFailure(failure, texts);
      if (!isAboutTheList(failure)) {
        setProblem(text); // the next one would fare no better
        break;
      }
      setProblems((now) => ({ ...now, [list.id]: text }));
    }
    if (isComplete && account.getState().offersCopy) {
      account.dismissCopy();
      account.chooseHousehold(householdId);
      window.location.hash = copied.length === 1 ? listHash(copied[0]) : documentsHash;
    }
  };
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!busy) {
      setBusy(true);
      await copy();
      setBusy(false);
    }
  };

  return (
    // A tap beside it does not close it: what was typed would be gone.
    <Dialog
      open
      onClose={(_, reason) => reason === 'escapeKeyDown' && account.dismissCopy()}
      fullWidth
      maxWidth="xs"
      aria-labelledby={`${id}-title`}
    >
      <form onSubmit={(e) => void submit(e)}>
        <DialogTitle id={`${id}-title`}>{t('copy.title')}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1, overflowWrap: 'anywhere' }}>
            {target === null
              ? t('copy.text.noHousehold')
              : parties.length > 1
                ? t('copy.text.choose')
                : t('copy.text', { household: target.name })}
          </DialogContentText>
          <DialogContentText sx={{ mb: 2 }}>{t('copy.after')}</DialogContentText>
          {target === null && (
            <TextField
              fullWidth
              margin="dense"
              label={t('copy.household.name')}
              autoComplete="off"
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              error={householdProblem !== null}
              helperText={householdProblem}
              slotProps={{ htmlInput: { maxLength: maxAccountNameLength } }}
            />
          )}
          {target !== null && parties.length > 1 && (
            <FormControl fullWidth sx={{ mb: 1 }}>
              <FormLabel id={`${id}-household`}>{t('copy.household')}</FormLabel>
              <RadioGroup aria-labelledby={`${id}-household`} value={target.id} onChange={(_, value) => setChosen(value)}>
                {parties.map((party) => (
                  <FormControlLabel
                    key={party.id}
                    value={party.id}
                    control={<Radio />}
                    label={party.name}
                    sx={{ overflowWrap: 'anywhere', '& .MuiFormControlLabel-label': { minWidth: 0 } }}
                  />
                ))}
              </RadioGroup>
            </FormControl>
          )}
          <Stack role="group" aria-label={t('copy.lists')} spacing={1}>
            {lists.map((list) => {
              const items = describeItems(list.items, texts);
              const isWanted = !left.has(list.id);
              return (
                <div key={list.id}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={isWanted}
                        onChange={(_, checked) => setLeft(new Set(checked ? [...left].filter((x) => x !== list.id) : [...left, list.id]))}
                      />
                    }
                    label={items}
                    sx={{ overflowWrap: 'anywhere', '& .MuiFormControlLabel-label': { minWidth: 0 } }}
                  />
                  {isWanted && (
                    <TextField
                      fullWidth
                      size="small"
                      margin="dense"
                      label={t('common.name')}
                      autoComplete="off"
                      value={nameOf(list)}
                      onChange={(e) => setNames({ ...names, [list.id]: e.target.value })}
                      error={problems[list.id] !== undefined}
                      helperText={problems[list.id]}
                      slotProps={{ htmlInput: { maxLength: maxDocumentNameLength, 'aria-label': t('copy.name', { items }) } }}
                    />
                  )}
                </div>
              );
            })}
          </Stack>
          {problem !== null && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {problem}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => account.dismissCopy()}>{t('join.notNow')}</Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {t('copy.submit')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/** Over every screen after signing in: the lists made on this device before can be copied to a household (PLAN.md D24). */
export function CopyListsDialog({ account }: { readonly account: AccountSession }) {
  const { status, me, toCopy, offersCopy, invitation } = useAccount(account);
  // An invitation comes first: the household one joins may be the one to copy to.
  return offersCopy && toCopy.length > 0 && status === 'signedIn' && me !== null && invitation === null ? (
    <CopyForm key={me.id} account={account} me={me} lists={toCopy} />
  ) : null;
}
