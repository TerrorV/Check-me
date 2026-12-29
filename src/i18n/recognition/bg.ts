import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'recognition.open': 'Сканирай бон или количка',
  'recognition.close': 'Затвори',

  'recognition.shelf.open': 'Намери на рафта',
  'recognition.shelf.hint': 'Снимай рафта. Продуктите от списъка, които се виждат, ще бъдат отбелязани. Застани толкова близо, че опаковките да се различават.',
  'recognition.shelf.privacy':
    'Снимката и имената от списъка се изпращат на сървъра и на услугата, която разпознава снимките за него. Там снимката не се пази, а от това устройство изчезва, щом затвориш този екран. Продуктите отмяташ ти.',
  'recognition.shelf.looking': {
    one: 'Търси се {count} продукт на рафта… Отнема около 10 секунди.',
    other: 'Търсят се {count} продукта на рафта… Отнема около 10 секунди.',
  },
  'recognition.shelf.photo': 'Снимка на рафта',
  'recognition.shelf.larger': 'Увеличи снимката',
  'recognition.shelf.smaller': 'Намали снимката',
  'recognition.shelf.found': {
    one: 'Отбелязан е {count} продукт от списъка.',
    other: 'Отбелязани са {count} продукта от списъка.',
  },
  'recognition.shelf.maybeMore': 'Може да има още и на неотбелязани места.',
  'recognition.shelf.list': 'Видени на снимката',
  'recognition.shelf.show': 'Покажи {name} на снимката, номер {number}',
  'recognition.shelf.marks': { one: '{count} място, отбелязано на снимката', other: '{count} места, отбелязани на снимката' },
  'recognition.shelf.mark': 'Номер {number}: {name}',
  'recognition.shelf.mark.place': 'отбелязано място {place} от {count}',
  'recognition.shelf.mark.unsure': 'не е сигурно',
  'recognition.shelf.mark.ticked': 'отметнато',
  'recognition.shelf.notSeen': 'Тук не се вижда: {names}.',
  'recognition.shelf.others': { one: 'още {count}', other: 'още {count}' },
  'recognition.shelf.nothing': 'На тази снимка не се вижда нищо от списъка. Направи друга, по-отблизо или на следващия рафт.',
  'recognition.shelf.nothingLeft': 'В този списък не остава нищо за купуване, затова няма какво да се търси.',
  'recognition.shelf.discard': 'Ще трябва да я направиш отново. Каквото вече е отметнато, остава отметнато.',

  'recognition.setup.wait': 'Момент…',
  'recognition.setup.signIn':
    'Снимките се разпознават за домакинство, затова първо влез в профила си. След това ще се върнеш в този списък.',
  'recognition.setup.nobody': 'В момента тук никой не може да влезе в профил, затова снимки не се разпознават.',
  'recognition.setup.household':
    'Снимките се разпознават за домакинство. Създай едно: можеш да си единственият му член и да поканиш други по-късно. Ако имаш покана за друго домакинство, отвори нея.',
  'recognition.setup.along': 'Този списък ще бъде в него.',
  'recognition.setup.into':
    'Този списък е само на това устройство. Ще бъде добавен в „{household}“ и всички членове ще могат да го виждат и променят.',
  'recognition.setup.which':
    'Този списък е само на това устройство. Избери в кое домакинство да бъде добавен; всичките му членове ще могат да го виждат и променят.',
  'recognition.setup.listName': 'Списък за пазаруване',
  'recognition.setup.key': 'Липсва само едно: ключ за {engine}, услугата, която разпознава снимките.',
  'recognition.setup.key.save': 'Запази и провери',
  'recognition.setup.ownKey': 'Използвай мой ключ',
  'recognition.setup.included': 'Използвай включеното в плана',
  'recognition.setup.check':
    'Разпознаването на снимки още не работи. Провери дали има ключ, дали касовите бонове и количките са включени и дали някой лимит за месеца не е достигнат.',
  'recognition.setup.ask': 'Попитай {names}.',
  'recognition.setup.shelf': 'Търсенето на продукти на рафта още не е включено.',
  'recognition.setup.shelf.model':
    'Снимките на рафтове ще се разпознават от модела {model}. Такава снимка може да струва повече от снимка на касов бон. В настройките можеш да избереш друг модел.',
  'recognition.setup.shelf.on': 'Включи',
  'recognition.setup.shelf.notIncluded': 'Търсенето на продукти на рафта не е част от включеното в плана.',
  'recognition.setup.shelf.admin':
    'Тук търсенето на продукти на рафта не е настроено. Който поддържа сървъра, може да избере модел за него с администраторския ключ.',
  'recognition.setup.connect':
    'Снимките се разпознават от сървъра, който пази наличностите ти. Това устройство още не знае как да се свърже с него.',
  'recognition.setup.connection': 'Адрес и ключ',
  'recognition.setup.admin':
    'Тук разпознаването на снимки не е настроено или месечният му лимит е достигнат. Който поддържа сървъра, може да промени това с администраторския ключ.',

  'recognition.mode.item': 'Продукт',
  'recognition.mode.receipt': 'Касов бон',
  'recognition.mode.cart': 'Количка',
  'recognition.mode.shelf': 'Рафт',
  'recognition.hint': 'Продукт, касов бон или пълна количка. Снимай достатъчно отблизо, за да се чете.',
  'recognition.take': 'Направи снимка',
  'recognition.choose': 'Избери снимка',
  'recognition.another': 'Друга снимка',
  'recognition.fromCamera': 'Снимка от камерата',
  'recognition.fromDevice': 'Снимка от това устройство',
  'recognition.privacy':
    'Снимката се изпраща на сървъра и на услугата, която разпознава снимките за него. Не се пази. Нищо в списъка не се променя, докато не потвърдиш.',

  'recognition.camera.picture': 'Картина от камерата',
  'recognition.camera.starting': 'Камерата се включва…',
  'recognition.camera.taking': 'Снима се…',
  'recognition.camera.light': 'Фенерче',
  'recognition.camera.privacy': 'Какво става със снимката',
  'recognition.camera.refused':
    'Камерата е блокирана за тази страница. За да я разрешиш, докосни иконата до адреса или отвори настройките на инсталираното приложение и разреши камерата. После отвори този екран отново.',
  'recognition.camera.missing': 'Не е намерена камера. Вместо това можеш да избереш снимка.',
  'recognition.camera.failed': 'Камерата не се включи. Може би я използва друго приложение.',
  'recognition.camera.stopped': 'Камерата спря.',

  'recognition.shrinking': 'Снимката се намалява…',
  'recognition.looking': 'Снимката се разпознава… Това може да отнеме минута.',
  'recognition.applying': 'Списъкът се обновява…',

  'recognition.nothing': 'На снимката няма разпознати продукти. Опитай с друга, по-отблизо и на по-силна светлина.',
  'recognition.notPhoto': 'Този файл не може да се отвори като снимка. Избери снимка във формат JPEG, PNG или WebP.',
  'recognition.lost': 'Снимката не пристигна, защото междувременно страницата се зареди наново. Направи или избери снимка пак.',
  'recognition.discard.title': 'Да се изхвърли ли тази снимка?',
  'recognition.discard.text': 'Нищо от нея още не е пренесено в списъка.',
  'recognition.discard': 'Изхвърли',
  'recognition.failure.tooLarge':
    'Снимката е твърде голяма за сървъра, въпреки че беше намалена. Който поддържа сървъра, може да увеличи допустимия размер.',
  'recognition.failure.unreadable': 'Сървърът не може да прочете тази снимка. Опитай с друга.',
  'recognition.failure.tooMany': 'Твърде много снимки за кратко време. Изчакай минута и опитай пак.',
  'recognition.failure.off': 'Разпознаването на снимки е изключено на сървъра.',
  'recognition.failure.noAnswer': 'Разпознаването не даде използваем отговор. Опитай пак или направи по-ясна снимка.',
  'recognition.failure.tooSlow': 'Разпознаването отне твърде много време. Опитай пак или снимай по-малко неща наведнъж.',

  'recognition.failure.limitReached':
    'Месечният лимит за разпознаване на снимки е достигнат. Ще работи пак от следващия месец или с по-висок лимит в настройките за разпознаване.',
  'recognition.failure.totalReached':
    'Този сървър вече разпозна всички снимки, които предлага за месеца. Ще продължи от следващия месец или веднага, ако домакинството има собствен ключ.',
  'recognition.failure.noEngine': 'За този вид снимки няма настроено разпознаване. Това се променя в настройките за разпознаване.',
  'recognition.failure.noKey': 'Няма API ключ за разпознаването на снимки. Въвежда се в настройките за разпознаване.',
  'recognition.failure.keyRefused':
    'Доставчикът на разпознаването не приема API ключа. Друг ключ се въвежда в настройките за разпознаване.',
  'recognition.failure.noCredit':
    'Акаунтът, който плаща за разпознаването, няма кредит или е достигнал лимита си за разходи. Собственикът му може да промени това при доставчика.',
  'recognition.failure.refused': 'Доставчикът на разпознаването отказа тази снимка. Опитай с друга.',
  'recognition.failure.unreachable': 'Няма връзка с разпознаването или то е претоварено. Опитай пак по-късно.',
  'recognition.failure.serviceKey':
    'Сървърът няма право да използва разпознаването на снимки. Това може да поправи само който поддържа сървъра.',
  'recognition.failure.internal': 'В момента разпознаването на снимки има проблем. Опитай пак по-късно.',
  'recognition.failure.badRequest':
    'Разпознаването на снимки не може да използва тази заявка. Може би версията му не е подходяща за това приложение.',
  'recognition.failure.notFound': 'Разпознаването на снимки не познава тази заявка. Може би версията му е стара.',
  'recognition.failure.notAllowed': 'Разпознаването на снимки не позволява тази заявка. Може би версията му не е подходяща за сървъра.',

  'recognition.check': 'Така ли е?',
  'recognition.ask': 'За уточняване',
  'recognition.question': 'Дали „{seen}“ е „{name}“ от списъка?',
  'recognition.remembered': 'Отговорът ще се помни за цялото домакинство.',
  'recognition.yes': 'Да',
  'recognition.no': 'Не',
  'recognition.tick': 'За отмятане',
  'recognition.add': 'За добавяне като купени',
  'recognition.confirm': 'Потвърди ({count})',
  'recognition.seen': 'На снимката: {seen}',
  'recognition.unsure': 'Не е сигурно, че е този продукт.',
  'recognition.notOnList': 'Вече не е в списъка.',
  'recognition.tickedMeanwhile': 'Междувременно вече е сред отметнатите.',
  'recognition.alreadyDone': 'Вече е сред отметнатите. Отметни го тук само ако е купен отново.',
  'recognition.change': 'Промени {name}',
  'recognition.addInstead': 'Добави като купен',
  'recognition.twice': 'Тук „{name}“ се отмята два пъти.',

  'recognition.settings.title': 'Разпознаване на снимки',
  'recognition.settings.open': 'Настройки за разпознаване',
  'recognition.settings.back': 'Към настройките на наличностите',
  'recognition.settings.toHousehold': 'Назад към домакинството',
  'recognition.settings.look': 'Виж дали работи',
  'recognition.settings.adminIntro':
    'Тези настройки определят къде отиват снимките и кой плаща, затова имат отделен ключ: администраторския ключ на RecognitionService.',
  'recognition.settings.adminKey': 'Администраторски ключ',
  'recognition.settings.adminHelp': 'Не се запазва. Въвеждаш го всеки път, когато отвориш този екран.',
  'recognition.settings.adminMissing': 'Въведи администраторския ключ.',
  'recognition.settings.adminRefused': 'Този администраторски ключ не се приема. Въведи правилния.',
  'recognition.settings.continue': 'Продължи',
  'recognition.settings.loading': 'Настройките се зареждат',

  'recognition.settings.about': 'Преди да въведеш ключ',
  'recognition.settings.aboutBill':
    'Плаща собственикът на API ключа: доставчикът, например Anthropic за Claude, му начислява всяка снимка.',
  'recognition.settings.aboutLimit':
    'Първо задай лимит за разходи при доставчика. Само той може наистина да спре разходите, а лимитите на този екран са по приблизителна оценка.',
  'recognition.settings.aboutPhotos':
    'Всяка снимка отива при този доставчик заедно с имената на продуктите, които остават за купуване. На касов бон може да има лични данни.',
  'recognition.settings.aboutLogin': 'Трябва да е API ключ. Вход или абонамент за Claude не върши работа тук.',

  'recognition.settings.engines': 'Услуги за разпознаване',
  'recognition.settings.noEngines': 'RecognitionService не предлага услуги за разпознаване. Добавят се в неговата конфигурация.',
  'recognition.settings.key.none': 'Още няма ключ.',
  'recognition.settings.key.notNeeded': 'Няма ключ. Тази услуга работи и без него.',
  'recognition.settings.key.set': 'Ключ, завършващ на {last4}, въведен на {when}.',
  'recognition.settings.key.setShort': 'Ключ, въведен на {when}.',
  'recognition.settings.key.configured': 'Ключ, завършващ на {last4}, от конфигурацията на RecognitionService.',
  'recognition.settings.key.configuredShort': 'Ключ от конфигурацията на RecognitionService.',
  'recognition.settings.key.enter': 'Въведи ключ',
  'recognition.settings.key.replace': 'Смени ключа',
  'recognition.settings.key.field': 'Нов API ключ',
  'recognition.settings.key.help': 'Изпраща се на RecognitionService и не се пази в този браузър. Никой не може да го прочете тук отново.',
  'recognition.settings.key.missing': 'Въведи API ключа.',
  'recognition.settings.key.wrong': 'API ключът е една дума без интервали, с латински букви, цифри и знаци. Копирай го отново.',
  'recognition.settings.key.save': 'Запази ключа',
  'recognition.settings.key.saved': 'Ключът е запазен. Провери дали работи.',
  'recognition.settings.key.remove': 'Премахни ключа',
  'recognition.settings.key.removeTitle': 'Да се премахне ли ключът на {engine}?',
  'recognition.settings.key.removeEffect': 'Снимките, за които е избрана услугата {engine}, няма да се разпознават, докато тя отново няма ключ.',
  'recognition.settings.key.removeAtProvider': 'Самият ключ остава валиден. За да го спреш окончателно, изтрий го при доставчика.',
  'recognition.settings.key.removed': 'Ключът е премахнат.',

  'recognition.settings.test': 'Провери',
  'recognition.settings.test.running': 'Проверява се. Може да отнеме минута…',
  'recognition.settings.test.hint': 'Проверката е малка истинска заявка и не струва почти нищо.',
  'recognition.settings.test.ok': 'Работи: {engine} отговори.',
  'recognition.settings.test.keyRefused': 'Доставчикът не приема този ключ. Провери дали е копиран целият и дали още съществува.',
  'recognition.settings.test.noCredit': 'Ключът се приема, но акаунтът му няма кредит или е достигнал лимита си за разходи.',
  'recognition.settings.test.noModel': 'Доставчикът не познава избрания модел или ключът няма право да го използва. Избери друг модел.',
  'recognition.settings.test.unreachable': 'Няма връзка с доставчика или той върна грешка. Опитай пак по-късно.',
  'recognition.settings.test.rateLimited': 'Доставчикът получава твърде много заявки от този акаунт. Изчакай минута и провери пак.',
  'recognition.settings.test.noKey': 'Няма ключ за проверка. Първо въведи ключ.',
  'recognition.settings.test.other': 'Проверката не успя: {code}.',

  'recognition.settings.choices': 'Услуга за всеки вид снимка',
  'recognition.settings.off': 'Изключено',
  'recognition.settings.allOff': 'Ако всички са изключени, снимки не се разпознават.',
  'recognition.settings.limits': 'Лимити за месец',
  'recognition.settings.limitsHelp': 'Общо за всички. Остави полето празно, ако не искаш лимит; 0 спира всички снимки.',
  'recognition.settings.photoLimit': 'Снимки',
  'recognition.settings.photoLimitWrong': 'Въведи цяло число, 0 или повече.',
  'recognition.settings.costLimit': 'Приблизителен разход',
  'recognition.settings.costLimitWrong': 'Въведи 0 или повече, с най-много 2 знака след запетаята.',
  'recognition.settings.save': 'Запази избора',
  'recognition.settings.saved': 'Запазено. Важи от следващата снимка.',

  'recognition.settings.usage': 'Този месец ({month})',
  'recognition.settings.usageOnly': 'Този месец',
  'recognition.settings.photos': { one: '{count} снимка', other: '{count} снимки' },
  'recognition.settings.cost': 'Приблизителен разход: {cost}',
  'recognition.settings.costUnknown': 'Приблизителен разход: неизвестен',
  'recognition.settings.costNote': 'Това е приблизителна оценка, а не сметка. Точната сума знае само доставчикът.',
  'recognition.settings.withoutCost': {
    one: 'Разходът за {count} снимка не е известен и не е включен.',
    other: 'Разходът за {count} снимки не е известен и не е включен.',
  },
  'recognition.settings.limitReached': 'Месечният лимит е достигнат. Снимки няма да се разпознават до следващия месец или до по-висок лимит.',

  'recognition.settings.failure.notFound': 'RecognitionService вече няма тази услуга. Обнови екрана.',
  'recognition.settings.failure.badRequest':
    'RecognitionService не прие това. Може услугите или моделите му да са се променили: обнови екрана и опитай пак.',
  'recognition.settings.failure.tooLarge': 'Въведеното е твърде дълго за RecognitionService. Провери дали е копиран само ключът.',
  'recognition.settings.failure.unsupported': 'RecognitionService не може да прочете това, което приложението изпраща. Може би версията му е друга.',
  'recognition.settings.failure.noService': 'В InventoryService няма настроен RecognitionService, затова тук няма какво да се избира.',
  'recognition.settings.failure.unreachable': 'InventoryService няма връзка с RecognitionService. Провери дали работи.',
  'recognition.settings.failure.badAnswer': 'InventoryService не може да прочете отговора на RecognitionService. Може би версията му е друга.',
  'recognition.settings.failure.timeout': 'RecognitionService не отговори навреме. Опитай пак.',
  'recognition.settings.failure.stale': 'Това, което виждаш тук, може вече да не е актуално.',

  'recognition.included.left': {
    one: 'Остава {count} от {photos} снимки, включени в плана за този месец.',
    other: 'Остават {count} от {photos} снимки, включени в плана за този месец.',
  },
  'recognition.included.usedUp': 'Снимките, включени в плана за този месец, свършиха. От следващия месец ще има нови.',
  'recognition.included.paid': 'В платения план има повече снимки.',
  'recognition.included.unavailable': 'В момента разпознаването на снимки не може да се използва. Опитай пак по-късно.',
  'recognition.included.ownKey': 'Със собствен ключ можеш да продължиш веднага.',
  'recognition.included.askOwner': 'Собственик на домакинството може да въведе свой ключ и разпознаването ще продължи веднага.',
  'recognition.own.left': {
    one: 'Остава {count} снимка за този месец до зададения от теб лимит.',
    other: 'Остават {count} снимки за този месец до зададения от теб лимит.',
  },
  'recognition.own.noKey': 'Разпознаването на снимки още не работи: нужен е ключ.',
  'recognition.own.allOff': 'Разпознаването е изключено за всички видове снимки. Можеш да промениш това в „Още“.',
  'recognition.key.which': 'Как се разпознават снимките',
  'recognition.key.included': 'Включено в плана',
  'recognition.key.included.help': 'Няма какво да се настройва. От плана зависи колко снимки има всеки месец.',
  'recognition.key.own': 'Мой ключ',
  'recognition.key.own.help':
    'Въвеждаш ключ от доставчик, например Anthropic. Доставчикът ти начислява всяка снимка и няма друг лимит освен твоя.',
  'recognition.key.notYet':
    'Засега снимките се разпознават с включеното в плана. Твоят ключ ще го замени, щом бъде въведен и проверен тук.',
  'recognition.key.from': 'Откъде се взима ключ?',
  'recognition.key.claude.account': 'За Claude си направи акаунт в Claude Console, сайта на доставчика Anthropic.',
  'recognition.key.claude.open': 'Отвори Claude Console',
  'recognition.key.claude.credit': 'Зареди там малко кредит. От него се плащат снимките.',
  'recognition.key.claude.create': 'Създай там API ключ, копирай го и го въведи тук.',
  'recognition.key.other':
    'Ключовете за друга услуга са на сайта на нейния доставчик: направи си акаунт там, създай API ключ и го копирай. Който поддържа този сървър, може да ти каже кой е доставчикът.',
  'recognition.more': 'Още: модели и лимити',
  'recognition.model.about': 'Моделът е програмата, която разглежда снимката. Не е нужно да променяш нищо тук.',
  'recognition.model.compare':
    'По-евтиният стига за повечето касови бонове и отделни продукти. Ако при снимка на пълна количка или рафт липсват неща, избери модел, който е по-добър с тях.',
  'recognition.model.cheaper': 'по-евтин',
  'recognition.model.carts': 'по-добър с колички и рафтове',
  'recognition.model.dearest': 'най-скъп',
  'recognition.household.choices': 'Модел за всеки вид снимка',
  'recognition.household.notNeeded': 'Няма ключ. Тази услуга работи и без него.',
  'recognition.household.about':
    'С този ключ снимат всички в домакинството. Членовете виждат дали разпознаването работи, но не и ключа или разхода.',
  'recognition.household.keyHelp': 'Изпраща се на този сървър и не се пази в този браузър. Никой не може да го прочете тук отново.',
  'recognition.household.noEngines': 'Този сървър няма услуги за разпознаване на снимки. Може да ги добави само който поддържа сървъра.',
  'recognition.household.works':
    'Разпознаването на снимки е готово. В списъците на домакинството за него има бутон „Сканирай бон или количка“.',
  'recognition.household.off':
    'В момента разпознаването на снимки не работи. Може още да не е настроено, месечният лимит да е достигнат или сървърът да няма връзка с него. Собственик на домакинството може да провери.',
  'recognition.household.forOwners': 'Само собствениците на домакинството виждат и променят ключа, моделите и лимитите.',
  'recognition.household.failure.ownerOnly': 'Само собственик на домакинството може да вижда и променя това.',
  'recognition.household.failure.noService': 'На този сървър няма разпознаване на снимки.',
  'recognition.household.failure.notSetUp':
    'На този сървър разпознаването на снимки не е настроено за домакинства. Може да го поправи само който поддържа сървъра.',
  'recognition.household.failure.unreachable': 'В момента сървърът няма връзка с разпознаването на снимки. Опитай пак по-късно.',
  'recognition.household.failure.broken':
    'Разпознаването на снимки има проблем на този сървър. Опитай пак по-късно. Ако продължи, кажи на този, който поддържа сървъра.',
  'recognition.household.failure.timeout': 'Разпознаването на снимки не отговори навреме. Опитай пак.',
  'recognition.household.failure.notFound': 'Тази услуга вече я няма. Обнови екрана.',
  'recognition.household.failure.badRequest':
    'Това не беше прието. Може услугите или моделите да са се променили: обнови екрана и опитай пак.',
  'recognition.household.failure.tooLarge': 'Въведеното е твърде дълго. Провери дали е копиран само ключът.',
} as const satisfies Translation<typeof english>;
