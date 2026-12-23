import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'recognition.open': 'Отметни от снимка',
  'recognition.close': 'Затвори',

  'recognition.shows': 'Какво има на снимката',
  'recognition.mode.item': 'Продукт',
  'recognition.mode.receipt': 'Касов бон',
  'recognition.mode.cart': 'Количка',
  'recognition.hint.item': 'Един продукт, възможно най-едър на снимката.',
  'recognition.hint.receipt': 'Целият касов бон, изгладен и достатъчно ясен за четене.',
  'recognition.hint.cart': 'Няколко продукта в количка, в торба или на маса. Скритите няма да се разпознаят.',
  'recognition.take': 'Направи снимка',
  'recognition.choose': 'Избери снимка',
  'recognition.fromCamera': 'Снимка от камерата',
  'recognition.fromDevice': 'Снимка от това устройство',
  'recognition.privacy':
    'Снимката се изпраща на твоя InventoryService и на разпознаването, което той използва. Не се пази. Нищо в списъка не се променя, докато не потвърдиш.',

  'recognition.shrinking': 'Снимката се намалява…',
  'recognition.looking': 'Снимката се разпознава… Това може да отнеме минута.',
  'recognition.applying': 'Списъкът се обновява…',

  'recognition.nothing': 'На снимката няма разпознати продукти. Опитай с друга, по-отблизо и на по-силна светлина.',
  'recognition.notPhoto': 'Този файл не може да се отвори като снимка. Избери снимка във формат JPEG, PNG или WebP.',
  'recognition.failure.tooLarge':
    'Снимката е твърде голяма за InventoryService, въпреки че беше намалена. Там трябва да се увеличи допустимият размер.',
  'recognition.failure.unreadable': 'InventoryService не може да прочете тази снимка. Опитай с друга.',
  'recognition.failure.tooMany': 'Твърде много снимки за кратко време. Изчакай минута и опитай пак.',
  'recognition.failure.off': 'Разпознаването на снимки е изключено в InventoryService.',
  'recognition.failure.noAnswer': 'Разпознаването не даде използваем отговор. Опитай пак или направи по-ясна снимка.',
  'recognition.failure.tooSlow': 'Разпознаването отне твърде много време. Опитай пак или снимай по-малко неща наведнъж.',

  'recognition.check': 'Така ли е?',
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
} as const satisfies Translation<typeof english>;
