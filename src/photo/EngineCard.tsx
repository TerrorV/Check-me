import { useId, useState, type FormEvent } from 'react';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import type { InventoryResult, RecognitionEngine, RecognitionTest } from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { formatWhen } from '../inventory/stockFormat';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { describeAdminFailure, describeTestCode } from './failures';
import { isSecret } from './secret';
import { SecretField } from './SecretField';

/** "Key ending in AAAA, set 23 Dec 2026, 08:00." */
function describeKey({ key, needsKey }: RecognitionEngine, ofHousehold: boolean, texts: Texts): string {
  const { t } = texts;
  if (key === null) {
    return t(
      needsKey ? 'recognition.settings.key.none' : ofHousehold ? 'recognition.household.notNeeded' : 'recognition.settings.key.notNeeded',
    );
  }
  const { last4, setAt } = key;
  if (key.isConfigured || setAt === null) {
    return last4 === null ? t('recognition.settings.key.configuredShort') : t('recognition.settings.key.configured', { last4 });
  }
  const when = formatWhen(setAt, texts);
  return last4 === null ? t('recognition.settings.key.setShort', { when }) : t('recognition.settings.key.set', { last4, when });
}

type Notice = { readonly kind: 'success' | 'warning'; readonly text: string } | { readonly kind: 'problem'; readonly problem: Problem };

interface EngineCardProps {
  readonly engine: RecognitionEngine;
  readonly ofHousehold: boolean;
  /** Saves the key; gives what a test of it found out, or null when it was not tested. */
  readonly onSave: (key: string) => Promise<InventoryResult<RecognitionTest | null>>;
  readonly onTest: () => Promise<InventoryResult<RecognitionTest>>;
  readonly onRemove: () => Promise<InventoryResult<void>>;
  /** The key was set or removed: reads the settings again. */
  readonly onChanged: () => Promise<unknown>;
}

/** An engine and its key: enter or replace it, test it, remove it. The key is in the field until it is saved, and nowhere else. */
export function EngineCard({ engine, ofHousehold, onSave, onTest, onRemove, onChanged }: EngineCardProps) {
  const texts = useTexts();
  const { t } = texts;
  const titleId = useId();
  /** The key being typed; null while its field is closed. */
  const [typed, setTyped] = useState<string | null>(null);
  const [typedError, setTypedError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<'key' | 'test' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const { name, key, needsKey } = engine;

  /** Runs one call; the value when it succeeded, else undefined after showing why not. */
  const run = async <T,>(doing: 'key' | 'test', request: Promise<InventoryResult<T>>): Promise<{ readonly value: T } | undefined> => {
    setBusy(doing);
    setNotice(null);
    const result = await request;
    setBusy(null);
    if (!result.ok) {
      setNotice({ kind: 'problem', problem: describeAdminFailure(result, texts) });
      return undefined;
    }
    return result;
  };

  const closeField = (): void => {
    setTyped(null);
    setTypedError(null);
  };

  const showTest = ({ ok, code }: RecognitionTest): void => {
    setNotice(
      ok
        ? { kind: 'success', text: t('recognition.settings.test.ok', { engine: name }) }
        : { kind: 'warning', text: describeTestCode(code, texts) },
    );
  };

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const next = (typed ?? '').trim();
    if (!isSecret(next)) {
      setTypedError(t(next === '' ? 'recognition.settings.key.missing' : 'recognition.settings.key.wrong'));
      return;
    }
    const saved = await run('key', onSave(next));
    if (saved !== undefined) {
      closeField();
      if (saved.value === null) {
        setNotice({ kind: 'success', text: t('recognition.settings.key.saved') });
      } else {
        showTest(saved.value);
      }
      await onChanged();
    }
  };

  const test = async (): Promise<void> => {
    const answer = await run('test', onTest());
    if (answer !== undefined) {
      showTest(answer.value);
    }
  };

  const remove = async (): Promise<void> => {
    setAsking(false);
    if ((await run('key', onRemove())) !== undefined) {
      setNotice({ kind: 'success', text: t('recognition.settings.key.removed') });
      await onChanged();
    }
  };

  return (
    <Card component="section" variant="outlined" aria-labelledby={titleId}>
      <CardContent>
        <Stack spacing={1.5}>
          <div>
            <Typography id={titleId} variant="subtitle1" component="h3" sx={{ overflowWrap: 'anywhere' }}>
              {name}
            </Typography>
            <Typography variant="body2" color="textSecondary" sx={{ overflowWrap: 'anywhere' }}>
              {describeKey(engine, ofHousehold, texts)}
            </Typography>
          </div>
          {typed === null ? (
            <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant={key === null && needsKey ? 'contained' : 'outlined'}
                disabled={busy !== null}
                onClick={() => {
                  setNotice(null);
                  setTyped('');
                }}
              >
                {t(key === null ? 'recognition.settings.key.enter' : 'recognition.settings.key.replace')}
              </Button>
              {(key !== null || !needsKey) && (
                <Button size="small" variant="outlined" disabled={busy !== null} onClick={() => void test()}>
                  {t('recognition.settings.test')}
                </Button>
              )}
              {key !== null && !key.isConfigured && (
                <Button size="small" color="error" startIcon={<DeleteOutlineRounded />} disabled={busy !== null} onClick={() => setAsking(true)}>
                  {t('recognition.settings.key.remove')}
                </Button>
              )}
            </Stack>
          ) : (
            <Stack component="form" noValidate spacing={1} onSubmit={(e) => void save(e)} aria-labelledby={titleId}>
              <SecretField
                label={t('recognition.settings.key.field')}
                help={t(ofHousehold ? 'recognition.household.keyHelp' : 'recognition.settings.key.help')}
                value={typed}
                error={typedError}
                disabled={busy !== null}
                onChange={(value) => {
                  setTyped(value);
                  setTypedError(null);
                }}
              />
              <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                <Button
                  disabled={busy !== null}
                  onClick={() => {
                    closeField();
                    setNotice(null);
                  }}
                >
                  {t('common.cancel')}
                </Button>
                <Button type="submit" variant="contained" disabled={busy !== null}>
                  {t(ofHousehold ? 'recognition.setup.key.save' : 'recognition.settings.key.save')}
                </Button>
              </Stack>
            </Stack>
          )}
          {(busy === 'test' || (busy === 'key' && typed !== null && ofHousehold)) && <Alert severity="info">{t('recognition.settings.test.running')}</Alert>}
          {notice !== null &&
            (notice.kind === 'problem' ? <ProblemAlert problem={notice.problem} /> : <Alert severity={notice.kind}>{notice.text}</Alert>)}
        </Stack>
      </CardContent>
      {asking && (
        <ConfirmDialog
          title={t('recognition.settings.key.removeTitle', { engine: name })}
          lines={[t('recognition.settings.key.removeEffect', { engine: name }), t('recognition.settings.key.removeAtProvider')]}
          confirmLabel={t('recognition.settings.key.remove')}
          onConfirm={() => void remove()}
          onClose={() => setAsking(false)}
        />
      )}
    </Card>
  );
}
