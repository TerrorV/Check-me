import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  // The places, in the bar at the side or at the bottom: short words.
  'business.place.today': 'Hoy',
  'business.place.sell': 'Vender',
  'business.place.make': 'Hacer',
  'business.place.stock': 'Stock',
  'business.place.money': 'Dinero',
  'business.place.team': 'Equipo',

  'business.about': 'Para negocios pequeños, como una panadería, una cafetería o un taller: vender, producir y saber qué queda. Pensado para una tableta en el mostrador y un ordenador en la oficina.',
  'business.opening': 'Abriendo {name}',
  'business.signIn': 'Tu cuenta es la misma que en {family}.',
  'business.ended': 'Tu sesión ha terminado. Vuelve a iniciarla para continuar.',
  'business.noAccounts': 'En este servidor nadie puede iniciar sesión, así que {name} no se puede usar aquí.',
  'business.none': 'Todavía no estás en ningún negocio. Crea uno o abre una invitación de alguien que tenga uno.',
  'business.households': {
    one: 'Tu hogar está en {family}: {names}.',
    other: 'Tus hogares están en {family}: {names}.',
  },
  'business.toFamily': 'Abrir {family}',

  'business.new': 'Negocio nuevo',
  'business.new.create': 'Crear',
  'business.choose': '¿Qué negocio?',
  'business.switch': 'Negocio: {name}',
  'business.gone': 'Ya no estás en «{name}».',
  // What the business does: it only changes the examples.
  'business.trade': '¿A qué te dedicas?',
  'business.trade.hint': 'Solo cambia los ejemplos que ves aquí.',
  'business.trade.bakery': 'Panadería',
  'business.trade.cafe': 'Cafetería',
  'business.trade.workshop': 'Taller o impresión 3D',
  'business.trade.other': 'Otra cosa',

  // What each place is for.
  'business.today.text': 'Lo que se ha vendido y producido hoy, qué hacer después y qué comprar.',
  'business.sell.text': 'Toca lo que alguien compra y sale solo del stock.',
  'business.make.text': 'Di qué has hecho y cuánto. Los materiales salen solos del stock.',
  'business.stock.text': 'Tus productos y materiales, y cuánto queda de cada uno.',
  'business.money.text': 'Lo que ha entrado, lo que ha costado y lo que queda. El personal no ve esta página.',
  'business.example': 'Por ejemplo: {example}',
  'business.sell.bakery': '20 panecillos y 3 barras de pan.',
  'business.sell.cafe': '2 cafés y un trozo de tarta.',
  'business.sell.workshop': '2 soportes para móvil y una lámpara.',
  'business.sell.other': '3 unidades de una cosa y 1 de otra.',
  'business.make.bakery': '40 panecillos con 3 kg de harina, 2 de ellos quemados.',
  'business.make.cafe': '12 trozos de tarta con 1 kg de manzanas.',
  'business.make.workshop': '6 soportes para móvil con 300 g de filamento y 1 impresión fallida.',
  'business.make.other': '10 unidades con 2 kg de material, 1 fallida.',
  'business.stock.bakery': 'harina, mantequilla, levadura, panecillos, pan.',
  'business.stock.cafe': 'café en grano, leche, vasos, tarta.',
  'business.stock.workshop': 'filamento, tornillos, cajas, lámparas terminadas.',
  'business.stock.other': 'materiales, envases, productos terminados.',

  // Until a place has its page.
  'business.soon': 'Esta página todavía no está lista.',
  'business.soon.family': 'Mientras tanto, lo tienes en {family}.',
  'business.soon.sales': 'Ver las últimas ventas',
  'business.soon.stock': 'Abrir el stock',
  'business.soon.spending': 'Abrir los gastos',

  'business.signOut.text': 'Así cierras sesión también en {family} en este dispositivo, y se quita lo que ambas guardan aquí de tu cuenta. Lo que ya se ha enviado seguirá ahí cuando vuelvas a iniciar sesión.',
} as const satisfies Translation<typeof english>;
