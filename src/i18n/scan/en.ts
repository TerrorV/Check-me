/** Texts of the barcode scanner; in builds with the feature `scan` only. */
export const texts = {
  'scan.open': 'Scan to tick off',
  'scan.title': 'Scan a barcode',
  'scan.close': 'Close',

  'scan.number': 'Barcode number',
  'scan.useNumber': 'Use',
  'scan.numberIncomplete': 'Enter all 8, 12 or 13 digits under the barcode.',
  'scan.numberWrong': 'That number does not add up. Check it for a typing mistake.',

  'scan.picture': 'Camera picture',
  'scan.starting': 'Starting the camera…',
  'scan.aim': 'Point the camera at a barcode.',
  'scan.light': 'Light',
  'scan.tryAgain': 'Try again',
  'scan.problem.insecure': 'The camera only works over HTTPS. Open this page at its https:// address, or enter the number below.',
  'scan.problem.unsupported': 'This browser cannot use the camera. Enter the number below.',
  'scan.problem.refused':
    'The camera was refused. Allow it for this site in the browser settings and try again, or enter the number below.',
  'scan.problem.missing': 'No camera was found. Enter the number below.',
  'scan.problem.failed': 'The camera did not start; another app may be using it. Try again, or enter the number below.',
  'scan.problem.stopped': 'The camera stopped. Try again, or enter the number below.',
  'scan.problem.reader':
    'The barcode reader did not load. Check the internet connection and try again, or enter the number below.',

  'scan.lookingUp': 'Looking the product up…',
  'scan.ticked': 'Ticked off',
  'scan.tickedItem': 'Ticked off {name}',
  'scan.undo': 'Undo',
  'scan.undoItem': 'Undo {name}',

  'scan.which': 'Which item is this?',
  'scan.barcode': 'Barcode {barcode}.',
  'scan.reason.several': 'More than one item has this barcode.',
  'scan.reason.undone': 'The tick of “{name}” was undone.',
  'scan.reason.done': '“{name}” is already ticked off.',
  'scan.reason.new': 'This product is new here.',
  'scan.reason.notOnList': '“{name}” is not on the list.',
  'scan.choices': 'Items to get',
  'scan.addTitle': 'Not on the list: add it as bought',
  'scan.add': 'Add as bought',
  'scan.skip': 'Skip',
  'scan.credit': 'Product data:',
} as const;
