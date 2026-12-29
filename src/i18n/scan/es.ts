import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'scan.title': 'Escanea un código de barras',
  'scan.close': 'Cerrar',

  'scan.number': 'Código',
  'scan.useNumber': 'Usar',
  'scan.numberIncomplete': 'Escribe los 8, 12 o 13 dígitos que hay debajo del código de barras.',
  'scan.numberWrong': 'Ese número no es correcto. Revisa si te has equivocado en alguna cifra.',

  'scan.picture': 'Imagen de la cámara',
  'scan.starting': 'Encendiendo la cámara…',
  'scan.aim': 'Apunta con la cámara a un código de barras.',
  'scan.light': 'Linterna',
  'scan.tryAgain': 'Reintentar',
  'scan.problem.insecure': 'La cámara solo funciona con HTTPS. Abre esta página en su dirección https:// o escribe el número abajo.',
  'scan.problem.unsupported': 'Este navegador no puede usar la cámara. Escribe el número abajo.',
  'scan.problem.refused':
    'No hay permiso para usar la cámara. Dáselo a este sitio en los ajustes del navegador y vuelve a intentarlo, o escribe el número abajo.',
  'scan.problem.missing': 'No se ha encontrado ninguna cámara. Escribe el número abajo.',
  'scan.problem.failed':
    'La cámara no se ha encendido; puede que la esté usando otra aplicación. Vuelve a intentarlo o escribe el número abajo.',
  'scan.problem.stopped': 'La cámara se ha parado. Vuelve a intentarlo o escribe el número abajo.',
  'scan.problem.reader':
    'El lector de códigos no se ha cargado. Comprueba la conexión a internet y vuelve a intentarlo, o escribe el número abajo.',

  // Barcodes in the camera for photos (CameraBarcodes).
  'scan.camera.hint': 'Enseña un código de barras para tachar el producto, o haz una foto de un producto, un ticket o un carrito.',
  'scan.camera.unreadable': 'Ahora no se pueden leer los códigos de barras. Escribe el número o haz una foto.',
  'scan.camera.privacy': 'Los códigos de barras se leen en este dispositivo, sin foto.',
  'scan.type': 'Escribir el número del código',
  'scan.new': 'Código nuevo',

  'scan.lookingUp': 'Buscando el producto…',
  'scan.ticked': 'Tachados',
  'scan.tickedItem': 'Tachado: {name}',
  'scan.undo': 'Deshacer',
  'scan.undoItem': 'Deshacer: {name}',

  'scan.which': '¿Qué producto es?',
  'scan.barcode': 'Código de barras: {barcode}.',
  'scan.reason.several': 'Hay varios productos con este código de barras.',
  'scan.reason.undone': 'Has vuelto a poner «{name}» en la lista.',
  'scan.reason.done': '«{name}» ya está entre los tachados.',
  'scan.reason.new': 'Este producto es nuevo.',
  'scan.reason.notOnList': '«{name}» no está en la lista.',
  'scan.choices': 'Por comprar',
  'scan.addTitle': '¿No está en la lista? Añádelo como comprado',
  'scan.add': 'Añadir como comprado',
  'scan.skip': 'Omitir',
  'scan.credit': 'Datos del producto:',

  'scan.qrOpen': 'Escanear un código',
  'scan.qrTitle': 'Escanea un código QR',
  'scan.qrAim': 'Apunta con la cámara al código QR de una lista.',
  'scan.qrNoList': 'En ese código no hay ninguna lista. El otro móvil muestra el código QR de su lista en «Abrir lista».',
  'scan.qrInvitation': 'O en la aplicación: «Abrir lista» y después «Escanear un código».',
  'scan.qrProblem.insecure':
    'La cámara solo funciona con HTTPS. Abre esta página en su dirección https://, o cierra el escáner y escribe el enlace.',
  'scan.qrProblem.unsupported': 'Este navegador no puede usar la cámara. Cierra el escáner y escribe el enlace.',
  'scan.qrProblem.refused':
    'No hay permiso para usar la cámara. Dáselo a este sitio en los ajustes del navegador y vuelve a intentarlo, o cierra el escáner y escribe el enlace.',
  'scan.qrProblem.missing': 'No se ha encontrado ninguna cámara. Cierra el escáner y escribe el enlace.',
  'scan.qrProblem.failed':
    'La cámara no se ha encendido; puede que la esté usando otra aplicación. Vuelve a intentarlo, o cierra el escáner y escribe el enlace.',
  'scan.qrProblem.stopped': 'La cámara se ha parado. Vuelve a intentarlo, o cierra el escáner y escribe el enlace.',
  'scan.qrProblem.reader':
    'El lector de códigos no se ha cargado. Comprueba la conexión a internet y vuelve a intentarlo, o cierra el escáner y escribe el enlace.',
} as const satisfies Translation<typeof english>;
