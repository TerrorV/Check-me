import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'app.help': 'Помощ',
  'app.language': 'Език',
  'app.languageFailed': 'Езикът не се зареди. Провери връзката и опитай пак.',
  'app.newList': 'Нов списък',
  'app.openList': 'Отвори списък',
  'app.openingList': 'Списъкът се отваря',

  'common.cancel': 'Отказ',
  'common.name': 'Име',
  'common.nameMissing': 'Въведи име.',

  'update.ready': 'Има нова версия на {name}.',
  'update.later': 'По-късно',
  'update.reload': 'Презареди',

  'list.empty': 'Няма нищо за купуване.',
  'list.outstanding': 'За купуване',
  'list.done': 'Отметнати',
  'list.doneSection': 'Раздел с отметнатите',
  'list.doneCount': { one: 'Отметнат ({count})', other: 'Отметнати ({count})' },
  'list.edit': 'Редактирай {name}',

  'add.title': 'Добавяне на продукт',
  'add.field': 'Добави/търси',
  'add.submit': 'Добави',
  'add.amount': 'Количество',
  'add.amountOfNew': 'Количество на новия продукт',
  'add.matches': 'Отметнати продукти, които съвпадат',
  'add.putBack': 'Върни в списъка',

  'amount.quantity': 'Количество',
  'amount.unit': 'Мерна единица',
  'amount.decimals': 'Въведи число с най-много 3 знака след запетаята.',
  'amount.tooSmall': 'Въведи число, по-голямо от 0.',

  'unit.pcs': { one: 'бр.', other: 'бр.' },
  'unit.g': 'г',
  'unit.kg': 'кг',
  'unit.ml': 'мл',
  'unit.l': 'л',

  'edit.title': 'Редактиране на продукт',
  'edit.nameTaken': '„{name}“ вече е в списъка.',
  'edit.nameRefused': 'Това име не може да се използва.',
  'edit.remove': 'Премахни',
  'edit.save': 'Запази',

  'openList.title': 'Отваряне на списък',
  'openList.share': 'Сподели този списък:',
  'openList.qr': 'QR код с връзката към този списък',
  'openList.qrHint': 'Сканирай кода с друг телефон, за да отвориш списъка на него.',
  'openList.field': 'ID или връзка към списък',
  'openList.invalid': 'Това не е ID или връзка към списък.',
  'openList.open': 'Отвори',
} as const satisfies Translation<typeof english>;
