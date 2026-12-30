import { parseAmount, type AmountError } from '../screens/amount';

const none = /^(?:0+(?:[.,]0*)?)?$/;

/** A typed number in which 0 and nothing are none, unlike in `parseAmount`; or what is wrong with it. */
export function readCount(text: string): number | AmountError {
  if (none.test(text.trim())) {
    return 0;
  }
  const parsed = parseAmount(text, null);
  return parsed.ok ? (parsed.amount?.quantity ?? 0) : parsed.error;
}
