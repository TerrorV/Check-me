// A provider of a language model for the tests, started by scripts/e2e.sh: `node e2e/fakeProvider.ts <port>`. It speaks
// as much of `POST /v1/chat/completions` as RecognitionService's kind `openai-compatible` uses, looks at no photo and
// calls nobody. RecognitionService's own fake engine only says yes to a name that equals the product's (CM-110).
import { createServer } from 'node:http';

/** What every photo shows. */
const products = ['Pampers гащи', 'Zewa Deluxe'];
/** The entries of the list that are in the photo, with the position of the product. */
const answers: Readonly<Record<string, { readonly answer: string; readonly item: number }>> = {
  памперси: { answer: 'unsure', item: 0 },
  'тоалетна хартия': { answer: 'yes', item: 1 },
};

/** What every photo shows to the model `receipt` (CM-128): a made-up receipt, whose lines add up to its total. */
const receipt = {
  kind: 'receipt',
  items: [
    { name: 'Прясно мляко Горски извор 3.6%', quantity: 2, unit: 'l', paid: '3.58', barcode: null, confidence: 0.95 },
    { name: 'Хляб пълнозърнест', quantity: 1, unit: 'pcs', paid: '1.09', barcode: null, confidence: 0.9 },
    { name: 'Дъвки', quantity: 1, unit: 'pcs', paid: '0.98', barcode: null, confidence: 0.3 },
  ],
  receipt: { shop: 'Sample market', date: '2026-12-28', currency: 'EUR', total: '5.65' },
};
const onReceipt: Readonly<Record<string, number>> = { мляко: 0, хляб: 1 };

interface Question {
  readonly model?: string;
  readonly messages: readonly { readonly role: string; readonly content: string | readonly { readonly type: string; readonly text?: string }[] }[];
}

/** The answer to one question: RecognitionService ends it with a line for each entry of the list, `0: "milk"`. */
function reply({ model, messages }: Question): string {
  const parts = messages.find(({ role }) => role === 'user')?.content ?? [];
  const text = typeof parts === 'string' ? parts : parts.map((part) => part.text ?? '').join('\n');
  const list = [...text.matchAll(/^(\d+): (".*")$/gm)].flatMap(([, number, quoted]) => {
    const name = JSON.parse(quoted) as string;
    const found = model !== 'receipt' ? answers[name] : name in onReceipt ? { answer: 'yes', item: onReceipt[name] } : undefined;
    return found === undefined ? [] : [{ number: Number(number), ...found }];
  });
  if (model === 'receipt') {
    return JSON.stringify({ ...receipt, list });
  }
  return JSON.stringify({ items: products.map((name) => ({ name, quantity: 1, unit: 'pcs', barcode: null, confidence: 0.9 })), list });
}

createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    const asked = request.method === 'POST' && request.url === '/v1/chat/completions';
    const content = asked ? reply(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Question) : 'fake provider';
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] }));
  });
}).listen(Number(process.argv[2]), '127.0.0.1');
