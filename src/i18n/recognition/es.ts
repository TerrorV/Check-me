import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'recognition.open': 'Tachar con una foto',
  'recognition.close': 'Cerrar',

  'recognition.shows': 'Qué muestra la foto',
  'recognition.mode.item': 'Producto',
  'recognition.mode.receipt': 'Ticket',
  'recognition.mode.cart': 'Carrito',
  'recognition.hint.item': 'Un solo producto, lo más grande posible en la foto.',
  'recognition.hint.receipt': 'El ticket entero, liso y lo bastante nítido para leerlo.',
  'recognition.hint.cart': 'Varios productos en un carrito, en una bolsa o en una mesa. Los que queden tapados no se reconocerán.',
  'recognition.take': 'Hacer una foto',
  'recognition.choose': 'Elegir una foto',
  'recognition.fromCamera': 'Foto de la cámara',
  'recognition.fromDevice': 'Foto de este dispositivo',
  'recognition.privacy':
    'La foto se envía a tu InventoryService y al reconocimiento que utiliza. No se guarda. Nada cambia en la lista hasta que confirmes.',

  'recognition.shrinking': 'Reduciendo la foto…',
  'recognition.looking': 'Reconociendo la foto… Puede tardar un minuto.',
  'recognition.applying': 'Actualizando la lista…',

  'recognition.nothing': 'No se ha encontrado ningún producto en esta foto. Prueba con otra, más de cerca y con más luz.',
  'recognition.notPhoto': 'Este archivo no se puede leer como foto. Elige una imagen JPEG, PNG o WebP.',
  'recognition.failure.tooLarge':
    'La foto es demasiado grande para InventoryService, aunque se ha reducido. Hay que aumentar allí el tamaño permitido.',
  'recognition.failure.unreadable': 'InventoryService no puede leer esta foto. Prueba con otra.',
  'recognition.failure.tooMany': 'Demasiadas fotos en poco tiempo. Espera un minuto y vuelve a intentarlo.',
  'recognition.failure.off': 'El reconocimiento de fotos está desactivado en InventoryService.',
  'recognition.failure.noAnswer': 'El reconocimiento no ha dado una respuesta útil. Vuelve a intentarlo o haz una foto más nítida.',
  'recognition.failure.tooSlow': 'El reconocimiento ha tardado demasiado. Vuelve a intentarlo o haz una foto con menos cosas.',

  'recognition.check': '¿Es correcto?',
  'recognition.tick': 'Para tachar',
  'recognition.add': 'Para añadir como comprados',
  'recognition.confirm': 'Confirmar ({count})',
  'recognition.seen': 'En la foto: {seen}',
  'recognition.unsure': 'No es seguro que sea este producto.',
  'recognition.notOnList': 'Ya no está en la lista.',
  'recognition.tickedMeanwhile': 'Mientras tanto se ha tachado.',
  'recognition.alreadyDone': 'Ya está entre los tachados. Márcalo aquí solo si lo has comprado otra vez.',
  'recognition.change': 'Cambiar {name}',
  'recognition.addInstead': 'Añadir como comprado',
  'recognition.twice': 'Aquí «{name}» está marcado dos veces.',
} as const satisfies Translation<typeof english>;
