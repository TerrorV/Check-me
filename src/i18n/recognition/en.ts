/** Texts of photo recognition (src/photo/); in builds with the feature `recognition` only. */
export const texts = {
  'recognition.open': 'Tick off from a photo',
  'recognition.close': 'Close',

  'recognition.shows': 'What the photo shows',
  'recognition.mode.item': 'Single item',
  'recognition.mode.receipt': 'Receipt',
  'recognition.mode.cart': 'Cart',
  'recognition.hint.item': 'One product, as large as possible in the photo.',
  'recognition.hint.receipt': 'The whole receipt, flat and sharp enough to read.',
  'recognition.hint.cart': 'Several products, in a cart, in a bag or on a table. Hidden ones are missed.',
  'recognition.take': 'Take a photo',
  'recognition.choose': 'Choose a photo',
  'recognition.fromCamera': 'Photo from the camera',
  'recognition.fromDevice': 'Photo from this device',
  'recognition.privacy':
    'The photo goes to your InventoryService and the recognition it uses. It is not kept. Nothing on the list changes until you confirm.',

  'recognition.shrinking': 'Making the photo smaller…',
  'recognition.looking': 'Looking at the photo… This can take a minute.',
  'recognition.applying': 'Updating the list…',

  'recognition.nothing': 'No products were found in this photo. Try another one, closer and with more light.',
  'recognition.notPhoto': 'This file cannot be read as a photo. Choose a JPEG, PNG or WebP picture.',
  'recognition.failure.tooLarge':
    'The photo is too large for InventoryService, although it was made smaller. Its size limit needs to be raised.',
  'recognition.failure.unreadable': 'InventoryService cannot read this photo. Try another one.',
  'recognition.failure.tooMany': 'Too many photos in a short time. Wait a minute and try again.',
  'recognition.failure.off': 'Photo recognition is switched off in InventoryService.',
  'recognition.failure.noAnswer': 'The recognition failed: it gave no usable answer. Try again, or take a sharper photo.',
  'recognition.failure.tooSlow': 'The recognition took too long. Try again, or take a photo with less on it.',

  'recognition.check': 'Is this right?',
  'recognition.tick': 'Tick these',
  'recognition.add': 'Add as bought',
  'recognition.confirm': 'Confirm ({count})',
  'recognition.seen': 'In the photo: {seen}',
  'recognition.unsure': 'Not sure about this one.',
  'recognition.notOnList': 'No longer on the list.',
  'recognition.tickedMeanwhile': 'Ticked off meanwhile.',
  'recognition.alreadyDone': 'Already ticked off. Tick it here only if you bought it again.',
  'recognition.change': 'Change {name}',
  'recognition.addInstead': 'Add as bought',
  'recognition.twice': '“{name}” is ticked twice here.',
} as const;
