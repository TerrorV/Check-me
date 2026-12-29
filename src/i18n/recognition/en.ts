/** Texts of photo recognition and its settings (src/photo/); in builds with the feature `recognition` only. */
export const texts = {
  'recognition.open': 'Scan a receipt or cart',
  'recognition.close': 'Close',

  // Finding things of the list on a photo of a shelf (ShelfDialog). The marks are never said to be all there are.
  'recognition.shelf.open': 'Find on the shelf',
  'recognition.shelf.hint': 'Take a photo of the shelf. What it shows of your list gets a mark. Go close enough to tell the packs apart.',
  'recognition.shelf.privacy':
    'The photo and the names on your list go to the server and to the service that reads photos for it. The photo is not kept there, and this device forgets it when you close this. You tick things off yourself.',
  'recognition.shelf.looking': {
    one: 'Looking for {count} product on the shelf… This takes about 10 seconds.',
    other: 'Looking for {count} products on the shelf… This takes about 10 seconds.',
  },
  'recognition.shelf.photo': 'Photo of the shelf',
  'recognition.shelf.larger': 'Make the photo larger',
  'recognition.shelf.smaller': 'Make the photo smaller',
  'recognition.shelf.found': {
    one: '{count} product from your list is marked.',
    other: '{count} products from your list are marked.',
  },
  'recognition.shelf.maybeMore': 'There may be more in places without a mark.',
  'recognition.shelf.list': 'Seen on the photo',
  'recognition.shelf.show': 'Show {name} on the photo, number {number}',
  'recognition.shelf.marks': { one: '{count} mark on the photo', other: '{count} marks on the photo' },
  'recognition.shelf.mark': 'Number {number}: {name}',
  'recognition.shelf.mark.place': 'mark {place} of {count}',
  'recognition.shelf.mark.unsure': 'not sure',
  'recognition.shelf.mark.ticked': 'ticked off',
  'recognition.shelf.notSeen': 'Not seen here: {names}.',
  'recognition.shelf.others': { one: '{count} more', other: '{count} more' },
  'recognition.shelf.nothing': 'Nothing from your list was seen on this photo. Take another one, closer or of the next shelf.',
  'recognition.shelf.nothingLeft': 'Nothing is left to get on this list, so there is nothing to look for.',
  'recognition.shelf.discard': 'You would have to take it again. What you have ticked off stays ticked off.',

  // What is still missing before the first photo, one step at a time (PhotoTask).
  'recognition.setup.wait': 'One moment…',
  'recognition.setup.signIn': 'Photos are read for a household, so sign in first. Afterwards you come back to this list.',
  'recognition.setup.nobody': 'Nobody can sign in here at the moment, so no photo can be read.',
  'recognition.setup.household':
    'Photos are read for a household. Make one: you can be its only member, and invite others later. If somebody has invited you to theirs, open that invitation instead.',
  'recognition.setup.along': 'This list goes into it.',
  'recognition.setup.into': 'Only this device has this list. It goes into {household}, and all its members can see and change it.',
  'recognition.setup.which': 'Only this device has this list. Choose the household it goes into; all its members can see and change it.',
  'recognition.setup.listName': 'Shopping list',
  'recognition.setup.key': 'One thing is missing: a key for {engine}, the service that reads the photos.',
  'recognition.setup.key.save': 'Save and check',
  'recognition.setup.ownKey': 'Use my own key',
  'recognition.setup.included': 'Use what is included',
  'recognition.setup.check':
    'Photo recognition does not work yet. Check that there is a key, that receipts and carts are switched on, and that no limit of this month is reached.',
  'recognition.setup.ask': 'Ask {names}.',
  'recognition.setup.shelf': 'Finding products on a shelf is not switched on yet.',
  'recognition.setup.shelf.model':
    'Photos of a shelf will be read by the model {model}. Such a photo can cost more than one of a receipt. You can choose another model in the settings.',
  'recognition.setup.shelf.on': 'Switch on',
  'recognition.setup.shelf.notIncluded': 'Finding products on a shelf is not part of what is included here.',
  'recognition.setup.shelf.admin':
    'Finding products on a shelf is not set up here. Whoever runs the server can choose a model for it, with the admin key.',
  'recognition.setup.connect': 'Photos are read by the server that keeps your inventory. This device does not know yet how to reach it.',
  'recognition.setup.connection': 'Address and key',
  'recognition.setup.admin':
    'Photo recognition is not set up here, or its monthly limit is reached. Whoever runs the server can change that, with the admin key.',

  'recognition.mode.item': 'Single item',
  'recognition.mode.receipt': 'Receipt',
  'recognition.mode.cart': 'Cart',
  'recognition.mode.shelf': 'Shelf',
  'recognition.hint': 'A product, a receipt or a full cart. Go close enough to read it.',
  'recognition.take': 'Take a photo',
  'recognition.choose': 'Choose a photo',
  'recognition.another': 'Another photo',
  'recognition.fromCamera': 'Photo from the camera',
  'recognition.fromDevice': 'Photo from this device',
  'recognition.privacy':
    'The photo goes to the server and to the service that reads photos for it. It is not kept. Nothing on the list changes until you confirm.',

  // The camera in the app (PhotoCamera), and why it shows no picture.
  'recognition.camera.picture': 'Camera picture',
  'recognition.camera.starting': 'Starting the camera…',
  'recognition.camera.taking': 'Taking the photo…',
  'recognition.camera.light': 'Light',
  'recognition.camera.privacy': 'What happens to the photo',
  'recognition.camera.refused':
    'The camera is blocked for this page. To allow it, tap the icon next to the address, or open the settings of the installed app, and allow the camera. Then open this again.',
  'recognition.camera.missing': 'No camera was found. You can choose a photo instead.',
  'recognition.camera.failed': 'The camera did not start. Another app may be using it.',
  'recognition.camera.stopped': 'The camera stopped.',

  'recognition.shrinking': 'Making the photo smaller…',
  'recognition.looking': 'Looking at the photo… This can take a minute.',
  'recognition.applying': 'Updating the list…',

  'recognition.nothing': 'No products were found in this photo. Try another one, closer and with more light.',
  'recognition.notPhoto': 'This file cannot be read as a photo. Choose a JPEG, PNG or WebP picture.',
  'recognition.lost': 'The photo did not arrive, because the page was loaded again meanwhile. Take or choose it again.',
  'recognition.discard.title': 'Discard this photo?',
  'recognition.discard.text': 'Nothing from it has been put on the list yet.',
  'recognition.discard': 'Discard',
  'recognition.failure.tooLarge':
    'The photo is too large for the server, although it was made smaller. Whoever runs the server can raise the limit.',
  'recognition.failure.unreadable': 'The server cannot read this photo. Try another one.',
  'recognition.failure.tooMany': 'Too many photos in a short time. Wait a minute and try again.',
  'recognition.failure.off': 'Photo recognition is switched off on the server.',
  'recognition.failure.noAnswer': 'The recognition failed: it gave no usable answer. Try again, or take a sharper photo.',
  'recognition.failure.tooSlow': 'The recognition took too long. Try again, or take a photo with less on it.',

  // One per `code` of RecognitionService's contract, for whoever took the photo.
  'recognition.failure.limitReached':
    'The monthly limit for photo recognition is reached. It works again next month, or with a higher limit in the photo recognition settings.',
  'recognition.failure.totalReached':
    'This server has read all the photos it includes for this month. It goes on next month, or at once with a key of your own.',
  'recognition.failure.noEngine':
    'Recognition is not set up for this kind of photo. That can be changed in the photo recognition settings.',
  'recognition.failure.noKey': 'Photo recognition has no API key. One is entered in the photo recognition settings.',
  'recognition.failure.keyRefused':
    'The provider of photo recognition does not accept the API key. Another one is entered in the photo recognition settings.',
  'recognition.failure.noCredit':
    'The account that pays for photo recognition has no credit left or has reached its spending limit. Its owner can change that with the provider.',
  'recognition.failure.refused': 'The provider of photo recognition refused this photo. Try another one.',
  'recognition.failure.unreachable': 'Photo recognition cannot be reached, or is too busy. Try again later.',
  'recognition.failure.serviceKey': 'The server is not allowed to use photo recognition. Whoever runs the server has to correct that.',
  'recognition.failure.internal': 'Photo recognition has a problem at the moment. Try again later.',
  'recognition.failure.badRequest': 'Photo recognition could not use this request. It may be another version than this app needs.',
  'recognition.failure.notFound': 'Photo recognition does not know this request. It may be an older version.',
  'recognition.failure.notAllowed': 'Photo recognition does not allow this request. It may be another version than the server needs.',

  'recognition.check': 'Is this right?',
  'recognition.ask': 'Please answer',
  'recognition.question': 'Is “{seen}” your “{name}”?',
  'recognition.remembered': 'Your answer is remembered for the household.',
  'recognition.yes': 'Yes',
  'recognition.no': 'No',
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

  // Settings of photo recognition, for whoever has the admin key (RecognitionSettingsScreen).
  'recognition.settings.title': 'Photo recognition',
  'recognition.settings.open': 'Photo recognition settings',
  'recognition.settings.back': 'Back to the inventory settings',
  'recognition.settings.toHousehold': 'Back to the household',
  'recognition.settings.look': 'See whether it works',
  'recognition.settings.adminIntro':
    'These settings decide where photos go and who pays, so they have a key of their own: the admin key of RecognitionService.',
  'recognition.settings.adminKey': 'Admin key',
  'recognition.settings.adminHelp': 'It is not saved. You enter it each time you open this screen.',
  'recognition.settings.adminMissing': 'Enter the admin key.',
  'recognition.settings.adminRefused': 'This admin key is not accepted. Enter the right one.',
  'recognition.settings.continue': 'Continue',
  'recognition.settings.loading': 'Loading the settings',

  'recognition.settings.about': 'Before you enter a key',
  'recognition.settings.aboutBill':
    'Whoever owns the API key pays: the provider, such as Anthropic for Claude, bills them for every photo.',
  'recognition.settings.aboutLimit':
    'Set a spending limit with the provider first. Only the provider can really stop the spending; the limits on this screen use an estimate.',
  'recognition.settings.aboutPhotos':
    'Every photo goes to that provider, with the names of the items still to get. A receipt can show personal data.',
  'recognition.settings.aboutLogin': 'It must be an API key. A Claude login or subscription does not work here.',

  'recognition.settings.engines': 'Engines',
  'recognition.settings.noEngines': 'RecognitionService offers no engine. Engines are added in its configuration.',
  'recognition.settings.key.none': 'No key yet.',
  'recognition.settings.key.notNeeded': 'No key. This engine works without one.',
  'recognition.settings.key.set': 'Key ending in {last4}, set {when}.',
  'recognition.settings.key.setShort': 'Key set {when}.',
  'recognition.settings.key.configured': 'Key ending in {last4}, from the configuration of RecognitionService.',
  'recognition.settings.key.configuredShort': 'Key from the configuration of RecognitionService.',
  'recognition.settings.key.enter': 'Enter key',
  'recognition.settings.key.replace': 'Replace key',
  'recognition.settings.key.field': 'New API key',
  'recognition.settings.key.help': 'It is sent to RecognitionService and not kept in this browser. Nobody can read it here again.',
  'recognition.settings.key.missing': 'Enter the API key.',
  'recognition.settings.key.wrong': 'An API key is one word without spaces, in Latin letters, digits and signs. Copy it again.',
  'recognition.settings.key.save': 'Save key',
  'recognition.settings.key.saved': 'Key saved. Test it to see whether it works.',
  'recognition.settings.key.remove': 'Remove key',
  'recognition.settings.key.removeTitle': 'Remove the key of {engine}?',
  'recognition.settings.key.removeEffect': 'Photos that use {engine} are then not recognized until it has a key again.',
  'recognition.settings.key.removeAtProvider': 'The key itself stays valid. To stop it for good, delete it with the provider.',
  'recognition.settings.key.removed': 'Key removed.',

  'recognition.settings.test': 'Test',
  'recognition.settings.test.running': 'Testing. This can take a minute…',
  'recognition.settings.test.hint': 'A test is a small real call and costs next to nothing.',
  'recognition.settings.test.ok': 'It works: {engine} answered.',
  'recognition.settings.test.keyRefused': 'The provider does not accept this key. Check that you copied all of it, and that it still exists.',
  'recognition.settings.test.noCredit': 'The key is accepted, but its account has no credit left or has reached its spending limit.',
  'recognition.settings.test.noModel': 'The provider does not know the chosen model, or this key may not use it. Choose another model.',
  'recognition.settings.test.unreachable': 'The provider could not be reached, or answered with an error. Try again later.',
  'recognition.settings.test.rateLimited': 'The provider is getting too many requests from this account. Wait a minute and test again.',
  'recognition.settings.test.noKey': 'There is no key to test. Enter one first.',
  'recognition.settings.test.other': 'The test failed: {code}.',

  'recognition.settings.choices': 'Engine for each kind of photo',
  'recognition.settings.off': 'Off',
  'recognition.settings.allOff': 'With all of them off, no photo is recognized.',
  'recognition.settings.limits': 'Limits per month',
  'recognition.settings.limitsHelp': 'For everybody together. Leave a field empty for no limit; 0 stops every photo.',
  'recognition.settings.photoLimit': 'Photos',
  'recognition.settings.photoLimitWrong': 'Use a whole number, 0 or more.',
  'recognition.settings.costLimit': 'Estimated cost',
  'recognition.settings.costLimitWrong': 'Use 0 or more, with up to 2 decimals.',
  'recognition.settings.save': 'Save choices',
  'recognition.settings.saved': 'Saved. It counts from the next photo on.',

  'recognition.settings.usage': 'This month ({month})',
  'recognition.settings.usageOnly': 'This month',
  'recognition.settings.photos': { one: '{count} photo', other: '{count} photos' },
  'recognition.settings.cost': 'Estimated cost: {cost}',
  'recognition.settings.costUnknown': 'Estimated cost: unknown',
  'recognition.settings.costNote': 'This is an estimate, not an invoice. Only the provider knows the real amount.',
  'recognition.settings.withoutCost': {
    one: 'The cost of {count} photo is not known and not included.',
    other: 'The cost of {count} photos is not known and not included.',
  },
  'recognition.settings.limitReached': 'The monthly limit is reached. No photo is recognized until next month or a higher limit.',

  // One per `code` for whoever changes the settings, where it means something else than for a photo.
  'recognition.settings.failure.notFound': 'RecognitionService no longer has this engine. Refresh the screen.',
  'recognition.settings.failure.badRequest':
    'RecognitionService did not accept this. Its engines or models may have changed: refresh the screen and try again.',
  'recognition.settings.failure.tooLarge': 'What you entered is too long for RecognitionService. Check that you copied only the key.',
  'recognition.settings.failure.unsupported': 'RecognitionService cannot read what this app sends. It may be another version.',
  'recognition.settings.failure.noService': 'InventoryService has no RecognitionService set up, so there is nothing to choose here.',
  'recognition.settings.failure.unreachable': 'InventoryService cannot reach RecognitionService. Check that it is running.',
  'recognition.settings.failure.badAnswer': 'RecognitionService gave an answer that InventoryService cannot read. It may be another version.',
  'recognition.settings.failure.timeout': 'RecognitionService did not answer in time. Try again.',
  'recognition.settings.failure.stale': 'What you see here may be out of date.',

  // The same with accounts: an owner of the household manages photo recognition, a member sees whether it works.
  // How it stands: the photos that the plan of a household includes (PLAN.md D25), or its own key.
  'recognition.included.left': {
    one: '{count} of {photos} included photos is left this month.',
    other: '{count} of {photos} included photos are left this month.',
  },
  'recognition.included.usedUp': 'The included photos of this month are used up. There are new ones next month.',
  'recognition.included.paid': 'A paid plan has more photos.',
  'recognition.included.unavailable': 'Photo recognition cannot be used at the moment. Try again later.',
  'recognition.included.ownKey': 'With a key of your own you can go on right away.',
  'recognition.included.askOwner': 'An owner of the household can enter a key of their own, and it goes on right away.',
  'recognition.own.left': {
    one: '{count} photo is left this month before the limit you have set.',
    other: '{count} photos are left this month before the limit you have set.',
  },
  'recognition.own.noKey': 'Photo recognition does not work yet: it needs a key.',
  'recognition.own.allOff': 'Photo recognition is switched off for every kind of photo. You can change that under “More”.',
  // Whose key, and where one comes from.
  'recognition.key.which': 'How photos are read',
  'recognition.key.included': 'Included',
  'recognition.key.included.help': 'Nothing to set up. Your plan says how many photos there are each month.',
  'recognition.key.own': 'My own key',
  'recognition.key.own.help':
    'You enter a key from a provider, such as Anthropic. The provider bills you for every photo, and there is no limit but your own.',
  'recognition.key.notYet':
    'Photos are still read with what is included. Your own key takes over once it has been entered and tested here.',
  'recognition.key.from': 'Where does a key come from?',
  'recognition.key.claude.account': 'For Claude, make an account in the Claude Console, the website of the provider Anthropic.',
  'recognition.key.claude.open': 'Open the Claude Console',
  'recognition.key.claude.credit': 'Put some credit on it there. The photos are paid from it.',
  'recognition.key.claude.create': 'Create an API key there, copy it and enter it here.',
  'recognition.key.other':
    'Another service has its keys on the website of its provider: make an account there, create an API key and copy it. Whoever runs this server can tell you which provider it is.',
  'recognition.more': 'More: models and limits',
  'recognition.model.about': 'The model is the program that looks at the photo. You need not change anything here.',
  'recognition.model.compare':
    'A cheaper one is enough for most receipts and single items. If things are missing from photos of a full cart or a shelf, choose one that is better with those.',
  'recognition.model.cheaper': 'cheaper',
  'recognition.model.carts': 'better with carts and shelves',
  'recognition.model.dearest': 'most expensive',
  'recognition.household.choices': 'Model for each kind of photo',
  'recognition.household.notNeeded': 'No key. This service works without one.',
  'recognition.household.about':
    'Everyone in the household takes photos with this key. Members see whether photo recognition works, but not the key or the cost.',
  'recognition.household.keyHelp': 'It is sent to this server and not kept in this browser. Nobody can read it here again.',
  'recognition.household.noEngines': 'This server has no service that reads photos. Only whoever runs the server can add one.',
  'recognition.household.works': 'Photo recognition is ready. The lists of this household have the button “Scan a receipt or cart” for it.',
  'recognition.household.off':
    'Photo recognition does not work at the moment. It may not be set up yet, the monthly limit may be reached, or the server cannot reach it. An owner of the household can look into it.',
  'recognition.household.forOwners': 'Only the owners of the household see and change the key, the models and the limits.',
  'recognition.household.failure.ownerOnly': 'Only an owner of the household can see and change this.',
  'recognition.household.failure.noService': 'This server has no photo recognition.',
  'recognition.household.failure.notSetUp':
    'Photo recognition is not set up for households on this server. Only whoever runs the server can correct that.',
  'recognition.household.failure.unreachable': 'The server cannot reach photo recognition at the moment. Try again later.',
  'recognition.household.failure.broken':
    'Photo recognition has a problem on this server. Try again later. If it stays, tell whoever runs the server.',
  'recognition.household.failure.timeout': 'Photo recognition did not answer in time. Try again.',
  'recognition.household.failure.notFound': 'This service is no longer there. Refresh the screen.',
  'recognition.household.failure.badRequest':
    'This was not accepted. The services or models may have changed: refresh the screen and try again.',
  'recognition.household.failure.tooLarge': 'What you entered is too long. Check that you copied only the key.',
} as const;
