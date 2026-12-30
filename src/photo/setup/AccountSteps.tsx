import { useEffect, useId, useState } from 'react';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import { findDocument, type AccountSession, type LooseDocument } from '../../account/AccountSession';
import { householdsOf, maxAccountNameLength, maxDocumentNameLength, type AccountFailure, type Me } from '../../account/api';
import { describeItems } from '../../account/describeDocument';
import { describeAccountFailure } from '../../account/failures';
import { ProviderButtons } from '../../account/ProviderButtons';
import { useAccount } from '../../account/useAccount';
import { useTexts } from '../../i18n/context';
import { newId } from '../../store/newId';
import { photoTexts, type PhotoPurpose } from '../modes';
import { Failed, Step, Waiting } from './Step';

interface AccountStepProps {
  readonly account: AccountSession;
  readonly onClose: () => void;
}

/** The server has not said whether it has accounts, or how to sign in. An answer changes what `PhotoTask` shows. */
export function UnknownAccount({ account, onClose }: AccountStepProps) {
  const { t } = useTexts();
  const [asked, setAsked] = useState(0);
  const [answered, setAnswered] = useState(0);
  useEffect(() => {
    let live = true;
    void account.check().then(() => {
      if (live) {
        setAnswered(asked + 1);
      }
    });
    return () => {
      live = false;
    };
  }, [account, asked]);
  return answered <= asked ? (
    <Waiting onClose={onClose} />
  ) : (
    <Failed problem={{ text: t('account.problem.offline') }} onAgain={() => setAsked(answered)} onClose={onClose} />
  );
}

export function SignInStep({ account, onClose }: AccountStepProps) {
  const { t } = useTexts();
  const { status, me, providers, signInProblem } = useAccount(account);
  const isAgain = status === 'ended' && me !== null;
  return (
    <Step
      lines={[
        t(providers?.length === 0 ? 'recognition.setup.nobody' : 'recognition.setup.signIn'),
        ...(isAgain ? [t('account.signIn.same', { name: me.displayName })] : []),
      ]}
      problem={signInProblem === null ? null : { text: t(signInProblem === 'cancelled' ? 'account.signIn.cancelled' : 'account.signIn.failed') }}
      onClose={onClose}
    >
      <ProviderButtons account={account} />
    </Step>
  );
}

/** A household has to be made or chosen. */
export interface MissingHousehold {
  /** Only this device has the list, so it goes into that household. */
  readonly list: LooseDocument | null;
}

interface FindHouseholdProps extends AccountStepProps {
  readonly me: Me;
  readonly listId: string;
  readonly onFound: (missing: MissingHousehold | null) => void;
}

/** Finds out whether a household has the list, and if not, whether one is needed first. */
export function FindHousehold({ account, me, listId, onFound, onClose }: FindHouseholdProps) {
  const texts = useTexts();
  const [failure, setFailure] = useState<AccountFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const householdIds = householdsOf(me).map((party) => party.id).join(' ');

  useEffect(() => {
    let live = true;
    const find = async (): Promise<void> => {
      for (const id of householdIds.split(' ').filter((x) => x !== '')) {
        const documents = await account.loadDocuments(id);
        if (!documents.ok && documents.code !== 'not_found') {
          if (live) {
            setFailure(documents);
          }
          return;
        }
      }
      // Without a database of the device there is nothing of it either.
      const onlyHere = await account.findOnlyHere(listId).catch(() => null);
      const found = findDocument(account.getState(), listId);
      if (found !== null && onlyHere?.isCopy === true) {
        await account.copyList(found.household.id, listId, found.document.name); // it broke off: the page was closed
      }
      if (live) {
        const isNeeded = found === null && (householdIds === '' || onlyHere?.isCopy === true);
        onFound(isNeeded ? { list: onlyHere?.list ?? null } : null);
      }
    };
    void find();
    return () => {
      live = false;
    };
  }, [account, householdIds, listId, onFound, attempt]);

  if (failure === null) {
    return <Waiting onClose={onClose} />;
  }
  const again = (): void => {
    setFailure(null);
    setAttempt((n) => n + 1);
  };
  return <Failed problem={{ text: describeAccountFailure(failure, texts) }} onAgain={again} onClose={onClose} />;
}

interface HouseholdStepProps extends AccountStepProps {
  readonly me: Me;
  readonly missing: MissingHousehold;
  readonly purpose: PhotoPurpose;
  /** The household is there, is the chosen one, and has the list if only this device had it. */
  readonly onDone: () => void;
}

/** Makes a household, or chooses the one that a list of this device goes into. */
export function HouseholdStep({ account, me, missing: { list }, purpose, onDone, onClose }: HouseholdStepProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  const { household } = useAccount(account);
  /** The same for every try, so that no try makes a second one. */
  const [newHouseholdId] = useState(newId);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [failure, setFailure] = useState<AccountFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const parties = householdsOf(me);
  const target = parties.find((party) => party.id === chosen) ?? household;

  const go = async (): Promise<AccountFailure | null> => {
    const householdId = target?.id ?? newHouseholdId;
    const refused = target === null ? await account.createHousehold(householdId, name.trim()) : null;
    if (refused !== null) {
      return refused;
    }
    if (list !== null) {
      const listName = describeItems(list.items, texts).slice(0, maxDocumentNameLength).trim() || t('recognition.setup.listName');
      const notMoved = await account.moveToHousehold(householdId, list.id, listName);
      if (notMoved !== null) {
        return notMoved;
      }
    }
    account.chooseHousehold(householdId);
    return null;
  };
  const submit = async (): Promise<void> => {
    if (busy) {
      return;
    }
    if (target === null && name.trim() === '') {
      setNameError(t('common.nameMissing'));
      return;
    }
    setBusy(true);
    setFailure(null);
    const problem = await go();
    setBusy(false);
    setFailure(problem);
    if (problem === null) {
      onDone();
    }
  };

  const lines =
    target === null
      ? [t('recognition.setup.household'), ...(list === null ? [] : [t('recognition.setup.along')])]
      : [parties.length > 1 ? t('recognition.setup.which') : t('recognition.setup.into', { household: target.name })];
  return (
    <Step
      lines={lines}
      problem={failure === null ? null : { text: describeAccountFailure(failure, texts) }}
      note={t(photoTexts[purpose].privacy)}
      onSubmit={() => void submit()}
      onClose={onClose}
      action={
        <Button type="submit" variant="contained" disabled={busy}>
          {t('recognition.settings.continue')}
        </Button>
      }
    >
      {target === null && (
        <TextField
          autoFocus
          fullWidth
          label={t('copy.household.name')}
          autoComplete="off"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(null);
          }}
          error={nameError !== null}
          helperText={nameError}
          slotProps={{ htmlInput: { maxLength: maxAccountNameLength } }}
        />
      )}
      {target !== null && parties.length > 1 && (
        <FormControl fullWidth>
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
    </Step>
  );
}
