import { useEffect, useRef, useState } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import type { InventoryApi } from '../../../inventory/client';
import { describeFailure, type Problem } from '../../../inventory/failures';
import { useTexts } from '../../../i18n/context';
import { placeHash } from '../../places';
import { useBusinessTexts } from '../../texts';
import { createStockApi, type ImportResult } from '../stockClient';
import { useStockTexts } from '../stockTexts';
import { checkRows, type CheckedRow } from './checked';
import { CheckStep } from './CheckStep';
import { decimalOf, readRow, rowsOf, type DraftRow } from './columns';
import { ColumnsStep } from './ColumnsStep';
import type { DecimalSign } from './numbers';
import { SourceStep } from './SourceStep';
import type { Sheet } from './sheet';

interface BringInProps {
  readonly api: InventoryApi;
  /** So many items are new or changed now. */
  readonly onDone: (count: number) => void;
}

/** The rows, and what the server said about them. */
interface Check {
  readonly drafts: readonly DraftRow[];

  readonly result: ImportResult;
  readonly isOld: boolean;
  readonly isEdited: boolean;
}

/** "Bring in a spreadsheet": a file or pasted cells, then which column is what, then what every row would do, and then it is done (PLAN.md D35). */
export function BringIn({ api, onDone }: BringInProps) {
  const texts = useTexts();
  const { t: own } = useBusinessTexts();
  const t = useStockTexts();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  /** Null: not said, so the numbers themselves or else the language say it. */
  const [saidDecimal, setSaidDecimal] = useState<DecimalSign | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState<'checking' | 'applying' | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = sheet === null ? 1 : check === null ? 2 : 3;
  const drafts = sheet === null ? [] : rowsOf(sheet.lines, sheet.hasHeading, sheet.columns);
  const decimal = saidDecimal ?? decimalOf(drafts, texts.decimalSign === ',' ? ',' : '.');

  // The button that led here is gone: the next step begins at its heading.
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current !== step) {
      lastStep.current = step;
      heading.current?.focus();
    }
  }, [step]);

  const toRows = (from: readonly DraftRow[]) => from.map((draft) => readRow(draft, decimal).row);

  /** Asks what these rows would do. When nobody answers, the last answer stays, marked as old. */
  const ask = async (next: readonly DraftRow[], isEdited: boolean): Promise<void> => {
    setProblem(null);
    if (next.length === 0) {
      setCheck(null); // all of them were left out
      return;
    }
    setBusy('checking');
    const answer = await api.insights(createStockApi).importItems(toRows(next));
    setBusy(null);
    if (answer.ok) {
      setCheck({ drafts: next, result: answer.value, isOld: false, isEdited });
      return;
    }
    setProblem(describeFailure(answer, texts));
    // What is put right stays put right, each row still with what was said about it before.
    setCheck((current) =>
      current === null
        ? null
        : { drafts: next, isOld: true, isEdited, result: { applied: false, rows: next.map(({ line }) => current.result.rows[current.drafts.findIndex((draft) => draft.line === line)]) } },
    );
  };
  const apply = async (allowLowerAmounts: boolean): Promise<void> => {
    if (check === null) {
      return;
    }
    setProblem(null);
    setBusy('applying');
    const answer = await api.insights(createStockApi).importItems(toRows(check.drafts), { apply: true, allowLowerAmounts });
    setBusy(null);
    if (!answer.ok) {
      const failure = describeFailure(answer, texts);
      const isUnknown = answer.status === 0 || answer.status >= 500;
      setProblem(isUnknown ? { ...failure, text: `${failure.text} ${t('stock.in.unknown')}` } : failure);
      setCheck({ ...check, isOld: true });
    } else if (answer.value.applied) {
      onDone(answer.value.rows.filter(({ status }) => status === 'new' || status === 'changed').length);
    } else {
      setProblem({ text: t('stock.in.moved') });
      setCheck({ ...check, result: answer.value });
    }
  };

  const rows: readonly CheckedRow[] = check === null ? [] : checkRows(check.drafts, decimal, check.result);
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <div>
        <Button component="a" href={placeHash('stock')} startIcon={<ArrowBackRounded />}>
          {own('business.place.stock')}
        </Button>
        <Typography ref={heading} tabIndex={-1} variant="h6" component="h2" sx={{ outline: 'none' }}>
          {t('stock.in.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('stock.in.step', { number: step, name: t(step === 1 ? 'stock.in.step.source' : step === 2 ? 'stock.in.step.columns' : 'stock.in.step.check') })}
        </Typography>
      </div>
      {sheet === null ? (
        <SourceStep onSheet={setSheet} />
      ) : check === null ? (
        <ColumnsStep
          {...{ sheet, decimal, problem }}
          busy={busy !== null}
          onSheet={(next) => {
            setSheet(next);
            setProblem(null);
          }}
          onDecimal={setSaidDecimal}
          onCheck={() => void ask(drafts, false)}
          onBack={() => {
            setSheet(null);
            setSaidDecimal(null);
            setProblem(null);
          }}
        />
      ) : (
        <CheckStep
          {...{ rows, decimal, busy, problem }}
          isOld={check.isOld}
          isEdited={check.isEdited}
          onRows={(next) => void ask(next, true)}
          onCheck={() => void ask(check.drafts, check.isEdited)}
          onApply={(allowLowerAmounts) => void apply(allowLowerAmounts)}
          onBack={() => {
            setCheck(null);
            setProblem(null);
          }}
        />
      )}
    </Stack>
  );
}
