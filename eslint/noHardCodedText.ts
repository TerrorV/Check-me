// ESLint rule (CM-076): text on screen comes from the catalogues in src/i18n/, never from the JSX.
// Node runs this file as is (type stripping), so only erasable TypeScript here.
import type { Rule } from 'eslint';

/** The part of an ESTree or JSX node the rule looks at; ESLint's own types have no JSX. */
interface Node {
  readonly type: string;
  readonly [key: string]: unknown;
}

/** Props whose text a user sees or hears. */
const textProps = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'error',
  'helperText',
  'label',
  'message',
  'placeholder',
  'primary',
  'reason',
  'secondary',
  'title',
]);

const letter = /\p{L}/u;
/** In any other prop: values such as "small" or "text.secondary" are not text, "Save" is. */
const capital = /^\s*\p{Lu}/u;

/** The strings an expression can put on screen itself; what it calls or names is not looked into. */
function strings(node: Node | null): { node: Node; text: string }[] {
  const of = (...keys: string[]) => keys.flatMap((key) => strings(node?.[key] as Node | null));
  switch (node?.type) {
    case 'Literal':
      return typeof node.value === 'string' ? [{ node, text: node.value }] : [];
    case 'TemplateLiteral': {
      const quasis = node.quasis as readonly { readonly value: { readonly raw: string } }[];
      return [
        { node, text: quasis.map((quasi) => quasi.value.raw).join('') },
        ...(node.expressions as readonly Node[]).flatMap(strings),
      ];
    }
    case 'ConditionalExpression':
      return of('consequent', 'alternate');
    case 'LogicalExpression':
    case 'BinaryExpression':
      return node.type === 'LogicalExpression' || node.operator === '+' ? of('left', 'right') : [];
    case 'ArrayExpression':
      return (node.elements as readonly (Node | null)[]).flatMap(strings);
    case 'JSXExpressionContainer':
    case 'TSAsExpression':
    case 'TSNonNullExpression':
    case 'TSSatisfiesExpression':
      return of('expression');
    default:
      return [];
  }
}

export const noHardCodedText: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { text: 'Hard-coded text "{{text}}": add it to the catalogues in src/i18n/ and use t(…).' },
  },
  create(context) {
    const report = (value: unknown, isText: RegExp): void => {
      for (const { node, text } of strings(value as Node | null)) {
        if (isText.test(text)) {
          context.report({ node: node as unknown as Rule.Node, messageId: 'text', data: { text: text.trim() } });
        }
      }
    };
    const listeners: Record<string, (node: Node) => void> = {
      JSXText(node: Node) {
        if (letter.test(node.value as string)) {
          context.report({ node: node as unknown as Rule.Node, messageId: 'text', data: { text: (node.value as string).trim() } });
        }
      },
      ':matches(JSXElement, JSXFragment) > JSXExpressionContainer': (node: Node) => report(node, letter),
      JSXAttribute(node: Node) {
        const { name } = node.name as { readonly name: unknown };
        report(node.value, typeof name === 'string' && textProps.has(name) ? letter : capital);
      },
      // Such as slotProps={{ list: { 'aria-label': 'Languages' } }}.
      'JSXAttribute Property'(node: Node) {
        const key = node.key as { readonly name?: string; readonly value?: unknown };
        if (textProps.has(String(key.name ?? key.value))) {
          report(node.value, letter);
        }
      },
    };
    return listeners as unknown as Rule.RuleListener;
  },
};
