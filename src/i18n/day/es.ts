import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'day.loading': 'Mirando el día de hoy',
  'day.unread': 'No se ha podido leer lo que se ha vendido y hecho hoy.',
  'day.old': 'No hay conexión con el servidor. Esto es de {when}.',

  'day.sold': 'Vendido hoy',
  'day.sold.none': 'Hoy todavía no se ha vendido nada.',
  'day.sold.for': 'Han entrado {amount}.',
  'day.sold.atLeast': 'Han entrado al menos {amount}. Una parte se vendió sin precio de venta.',
  'day.sold.unpriced': 'Sin precio de venta: {amount}',
  'day.sold.waiting': 'Las ventas que esperan en este dispositivo todavía no cuentan aquí.',
  'day.sell': 'Vender',

  'day.made': 'Hecho hoy',
  'day.made.none': 'Hoy todavía no se ha hecho nada.',
  'day.made.failed': '{amount} salieron mal',

  'day.next': 'Qué hacer ahora',
  'day.next.none': 'Hay suficiente de todo lo que haces.',
  'day.next.nothing': 'Todavía no se hace nada para tener en stock.',
  'day.next.lasts': 'Al ritmo habitual alcanza hasta el {date}',
  'day.next.keep': 'Quieres tener al menos {amount}',
  'day.make': 'Hacer',

  'day.buy': 'Qué comprar',
  'day.buy.none': 'No se está acabando nada.',
  'day.buy.lasts': 'Se acaba hacia el {date}',
  'day.buy.lowAt': 'Es poco con {amount}',
  'day.buy.put': 'Poner en la lista',
  'day.buy.putThis': 'Poner en la lista: {name}',
  'day.buy.putAll': { one: 'Poner {count} artículo en la lista', other: 'Poner los {count} artículos en la lista' },
  'day.buy.on': 'En la lista',
  'day.buy.allOn': 'Todo está en la lista «{list}».',
  'day.buy.done': 'En la lista «{list}»: {names}.',
  'day.buy.which': 'Lista',
  'day.buy.newList': 'El negocio todavía no tiene ninguna lista. La primera se crea sola, con el nombre «{list}».',
  'day.buy.listName': 'Lista de la compra',
  'day.buy.open': 'Abrir la lista',
  'day.buy.unread': 'No se han podido leer las listas del negocio.',
  'day.buy.full': 'La lista está llena. Quita antes algo de ella.',

  'day.soon': 'Qué usar pronto',
  'day.soon.none': 'No hay nada que usar en una semana.',

  'day.who': 'Quién ha hecho qué últimamente',
  'day.who.span': 'En los últimos 7 días.',
  'day.who.none': 'En los últimos 7 días no se ha vendido ni hecho nada.',
  'day.who.unread': 'No se ha podido leer quién ha hecho qué.',
  'day.who.sales': { one: '{count} venta', other: '{count} ventas' },
  'day.who.batches': { one: '{count} tanda', other: '{count} tandas' },
  'day.who.former': 'Un antiguo miembro',
  'day.who.unknown': 'No se sabe quién',
  'day.who.undone': 'Deshecho',
  'day.who.all': 'Todas las ventas y tandas',
} as const satisfies Translation<typeof english>;
