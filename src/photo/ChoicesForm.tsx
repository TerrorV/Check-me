import { useId, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { RecognitionAdmin, PhotoMode, RecognitionChoice, RecognitionSettings } from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { quantityText } from '../screens/amount';
import { describeAdminFailure } from './failures';
import { photoModes } from './modes';

const photoLimitPattern = /^\d{1,9}$/;
/** At most 2 decimals, so that "1.000" is not taken for 1 by somebody who writes a thousand that way. */
const costLimitPattern = /^\d{1,9}(?:[.,]\d{1,2})?$/;

/** The limit as a number, null for none, or undefined when the text is no limit. */
function parseLimit(text: string, pattern: RegExp): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') {
    return null;
  }
  return pattern.test(trimmed) ? Number(trimmed.replace(',', '.')) : undefined;
}

/** The option for a kind of photo that is not recognised. */
const off = '';

function valueOf(choice: RecognitionChoice | null): string {
  return choice === null ? off : JSON.stringify([choice.engine, choice.model]);
}

/**
 * What a model means for whoever pays, by the family in its name; nothing for others. Prices of 2026-12-23, carts as in the
 * first trial (Checkme.API docs/analysis/platform-direction.md).
 */
const meaningOf = [
  ['haiku', 'recognition.model.cheaper'],
  ['sonnet', 'recognition.model.carts'],
  ['opus', 'recognition.model.dearest'],
] as const;

const findMeaning = (model: string) => meaningOf.find(([family]) => model.toLowerCase().includes(family))?.[1];

/** What the user has changed and not saved yet; the rest shows the settings as they are. */
type Draft = Partial<Record<PhotoMode, string>> & { readonly photoLimit?: string; readonly costLimit?: string };

interface ChoicesFormProps {
  readonly settings: RecognitionSettings;
  /** What the cost limit is in; '' when not known. */
  readonly currency: string;
  readonly admin: RecognitionAdmin;
  /** Reads the settings again; true when that worked. */
  readonly onSaved: () => Promise<boolean>;
  /** Worded for the owner of a household, with what the models mean. */
  readonly ofHousehold: boolean;
}

/** Engine and model for each kind of photo, and the monthly limits. RecognitionService takes them all at once. */
export function ChoicesForm({ settings, currency, admin, onSaved, ofHousehold }: ChoicesFormProps) {
  const texts = useTexts();
  const { t } = texts;
  const titleId = useId();
  const [draft, setDraft] = useState<Draft>({});
  const [photoLimitError, setPhotoLimitError] = useState<string | null>(null);
  const [costLimitError, setCostLimitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  /** By the value of its option. */
  const offers = new Map(
    settings.engines.flatMap(({ name, models }) => models.map((model) => [valueOf({ engine: name, model }), { engine: name, model }])),
  );
  const chosen = (mode: PhotoMode): string => {
    const value = draft[mode] ?? valueOf(settings.modes[mode]);
    return offers.has(value) ? value : off;
  };
  const nameOf = ({ engine, model }: RecognitionChoice): string => {
    if (!ofHousehold) {
      return `${engine}: ${model}`;
    }
    const meaning = findMeaning(model);
    const name = settings.engines.length === 1 ? model : `${engine}: ${model}`;
    return meaning === undefined ? name : `${name} (${t(meaning)})`;
  };
  const meanings = new Set([...offers.values()].map(({ model }) => findMeaning(model)).filter((x) => x !== undefined));
  const limitText = (limit: number | null): string => quantityText({ quantity: limit ?? undefined }, texts);

  const change = (part: Draft): void => {
    setDraft((current) => ({ ...current, ...part }));
    setSaved(false);
    setProblem(null);
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setSaved(false);
    setProblem(null);
    // A limit that was not touched stays exactly as it is.
    const monthlyPhotoLimit = draft.photoLimit === undefined ? settings.monthlyPhotoLimit : parseLimit(draft.photoLimit, photoLimitPattern);
    const monthlyCostLimit = draft.costLimit === undefined ? settings.monthlyCostLimit : parseLimit(draft.costLimit, costLimitPattern);
    setPhotoLimitError(monthlyPhotoLimit === undefined ? t('recognition.settings.photoLimitWrong') : null);
    setCostLimitError(monthlyCostLimit === undefined ? t('recognition.settings.costLimitWrong') : null);
    if (monthlyPhotoLimit === undefined || monthlyCostLimit === undefined) {
      return;
    }
    const choice = (mode: PhotoMode): RecognitionChoice | null => offers.get(chosen(mode)) ?? null;
    setBusy(true);
    const result = await admin.saveChoices({
      // `shelf` is not shown here, so it goes back as it came: left out it would be switched off.
      modes: { ...settings.modes, item: choice('item'), receipt: choice('receipt'), cart: choice('cart') },
      monthlyPhotoLimit,
      monthlyCostLimit,
    });
    if (!result.ok) {
      setProblem(describeAdminFailure(result, texts));
    } else {
      setSaved(true);
      if (await onSaved()) {
        setDraft({});
      }
    }
    setBusy(false);
  };

  return (
    <Stack component="form" noValidate spacing={2} onSubmit={(e) => void submit(e)} aria-labelledby={titleId}>
      <Typography id={titleId} variant="h6" component="h2">
        {t(ofHousehold ? 'recognition.household.choices' : 'recognition.settings.choices')}
      </Typography>
      {ofHousehold && (
        <Typography variant="body2" color="textSecondary">
          {t('recognition.model.about')}
          {meanings.size > 1 && ` ${t('recognition.model.compare')}`}
        </Typography>
      )}
      {photoModes.map((mode) => (
        <TextField
          key={mode}
          select
          fullWidth
          label={t(`recognition.mode.${mode}`)}
          value={chosen(mode)}
          disabled={busy}
          onChange={(e) => change({ [mode]: e.target.value })}
          slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
        >
          <option value={off}>{t('recognition.settings.off')}</option>
          {[...offers].map(([value, choice]) => (
            <option key={value} value={value}>
              {nameOf(choice)}
            </option>
          ))}
        </TextField>
      ))}
      {photoModes.every((mode) => chosen(mode) === off) && <Alert severity="info">{t('recognition.settings.allOff')}</Alert>}
      <div>
        <Typography variant="subtitle1" component="h3">
          {t('recognition.settings.limits')}
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {t('recognition.settings.limitsHelp')}
        </Typography>
      </div>
      <TextField
        fullWidth
        label={t('recognition.settings.photoLimit')}
        inputMode="numeric"
        autoComplete="off"
        value={draft.photoLimit ?? limitText(settings.monthlyPhotoLimit)}
        disabled={busy}
        onChange={(e) => {
          change({ photoLimit: e.target.value });
          setPhotoLimitError(null);
        }}
        error={photoLimitError !== null}
        helperText={photoLimitError}
      />
      <TextField
        fullWidth
        label={t('recognition.settings.costLimit')}
        inputMode="decimal"
        autoComplete="off"
        value={draft.costLimit ?? limitText(settings.monthlyCostLimit)}
        disabled={busy}
        onChange={(e) => {
          change({ costLimit: e.target.value });
          setCostLimitError(null);
        }}
        error={costLimitError !== null}
        helperText={costLimitError}
        slotProps={{ input: { endAdornment: currency !== '' && <InputAdornment position="end">{currency}</InputAdornment> } }}
      />
      {saved && <Alert severity="success">{t('recognition.settings.saved')}</Alert>}
      {problem !== null && <ProblemAlert problem={problem} />}
      <div>
        <Button type="submit" variant="contained" disabled={busy}>
          {t('recognition.settings.save')}
        </Button>
      </div>
    </Stack>
  );
}
