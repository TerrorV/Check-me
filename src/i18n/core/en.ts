/** Texts every build has, by screen. English is the source of the other languages. */
export const texts = {
  'app.help': 'Help',
  'app.language': 'Language',
  'app.languageFailed': 'The language could not be loaded. Check the connection and try again.',
  'app.newList': 'New list',
  'app.openList': 'Open list',
  'app.openingList': 'Opening list',

  'common.cancel': 'Cancel',
  'common.name': 'Name',
  'common.nameMissing': 'Enter a name.',

  'update.ready': 'A new version of {name} is ready.',
  'update.later': 'Later',
  'update.reload': 'Reload',

  'list.empty': 'Nothing left to get.',
  'list.outstanding': 'Outstanding',
  'list.done': 'Done',
  'list.doneSection': 'Done section',
  'list.doneCount': { one: 'Done ({count})', other: 'Done ({count})' },
  'list.edit': 'Edit {name}',

  'add.title': 'Add item',
  'add.field': 'Add or search',
  'add.submit': 'Add',
  'add.amount': 'Amount',
  'add.amountOfNew': 'Amount of the new item',
  'add.matches': 'Matching done items',
  'add.putBack': 'Put back on the list',

  'amount.quantity': 'Quantity',
  'amount.unit': 'Unit',
  'amount.decimals': 'Use a number with up to 3 decimals.',
  'amount.tooSmall': 'Use a number above 0.',

  // Only words on screen: what is stored and sent stays pcs, g, kg, ml or l.
  'unit.pcs': { one: 'pcs', other: 'pcs' },
  'unit.g': 'g',
  'unit.kg': 'kg',
  'unit.ml': 'ml',
  'unit.l': 'l',

  'edit.title': 'Edit item',
  'edit.nameTaken': '"{name}" is already on this list.',
  'edit.nameRefused': 'That name cannot be used.',
  'edit.remove': 'Remove',
  'edit.save': 'Save',

  'openList.title': 'Open a list',
  'openList.share': 'Share this list:',
  'openList.qr': 'QR code with the link to this list',
  'openList.qrHint': 'Scan the code with another phone to open this list there.',
  'openList.field': 'List ID or share link',
  'openList.invalid': 'That is not a list ID or share link.',
  'openList.open': 'Open',
} as const;
