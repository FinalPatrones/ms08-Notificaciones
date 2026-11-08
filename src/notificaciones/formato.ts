/**
 * Formatos de los textos: dinero, cantidades y fechas. Los importes llegan como
 * string decimal y se operan con enteros escalados (BigInt), nunca con float.
 * Las fechas se muestran en la zona del usuario (`NOTIFICACIONES_ZONA`, por
 * defecto America/Bogota) con su abreviatura, para que no haya dudas.
 */

const ESCALA = 8;

function aEscalado(valor: string): bigint {
  const negativo = valor.startsWith('-');
  const [entero, fraccion = ''] = (negativo ? valor.slice(1) : valor).split(
    '.',
  );
  const escalado = BigInt(
    entero + fraccion.padEnd(ESCALA, '0').slice(0, ESCALA),
  );
  return negativo ? -escalado : escalado;
}

function deEscalado(valor: bigint, decimales: number): string {
  const negativo = valor < 0n;
  const absoluto = negativo ? -valor : valor;
  const factor = 10n ** BigInt(ESCALA - decimales);
  // Redondeo half-up al número de decimales pedido.
  const redondeado = (absoluto + factor / 2n) / factor;
  const texto = redondeado.toString().padStart(decimales + 1, '0');
  const entero = texto.slice(0, texto.length - decimales);
  const fraccion = texto.slice(texto.length - decimales);
  const signo = negativo && redondeado !== 0n ? '-' : '';
  return decimales === 0
    ? `${signo}${entero}`
    : `${signo}${entero}.${fraccion}`;
}

/** Producto exacto de dos decimales, redondeado a 2 decimales (`"10" × "228.41"`). */
export function multiplicar(a: string, b: string): string {
  const producto = (aEscalado(a) * aEscalado(b)) / 10n ** BigInt(ESCALA);
  return deEscalado(producto, 2);
}

/** Resta exacta `a − b` con todos los decimales significativos (hasta 8). */
export function restar(a: string, b: string): string {
  return quitarCeros(deEscalado(aEscalado(a) - aEscalado(b), ESCALA));
}

/** Valor absoluto de un decimal en texto. */
export function absoluto(valor: string): string {
  return valor.startsWith('-') ? valor.slice(1) : valor;
}

export function esCero(valor: string): boolean {
  return aEscalado(valor) === 0n;
}

function quitarCeros(valor: string): string {
  return valor.includes('.') ? valor.replace(/\.?0+$/, '') : valor;
}

function agruparMiles(entero: string): string {
  return entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** `"1520.355"` → `US$ 1.520,36` (formato de Colombia; otra moneda → su código). */
export function dinero(valor: string, moneda = 'USD'): string {
  const fijo = deEscalado(aEscalado(valor), 2);
  const negativo = fijo.startsWith('-');
  const [entero, fraccion] = absoluto(fijo).split('.');
  const simbolo = moneda === 'USD' ? 'US$' : moneda;
  return `${negativo ? '-' : ''}${simbolo} ${agruparMiles(entero)},${fraccion}`;
}

/** Cantidad de acciones: sin ceros sobrantes y con coma decimal (`"2.50"` → `2,5`). */
export function cantidad(valor: string): string {
  const limpio = quitarCeros(deEscalado(aEscalado(valor), ESCALA));
  const [entero, fraccion] = limpio.replace('-', '').split('.');
  const signo = limpio.startsWith('-') ? '-' : '';
  return `${signo}${agruparMiles(entero)}${fraccion ? `,${fraccion}` : ''}`;
}

/** Fecha y hora en la zona indicada, con su abreviatura: `27 nov 2026, 9:31 a. m. GMT-5`. */
export function fechaHora(iso: string | Date, zona: string): string {
  const fecha = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: zona,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
    .format(fecha)
    .replaceAll(' ', ' ')
    .replaceAll(' ', ' ');
}

/** Día civil `2026-11-26` → `jueves, 26 de noviembre de 2026` (sin zona: es una fecha local del mercado). */
export function diaLargo(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(anio, mes - 1, dia)));
}

/** `"09:30:00"` o `"09:30"` → `9:30`. */
export function horaCorta(hora: string): string {
  const [h, m] = hora.split(':');
  return `${Number(h)}:${m}`;
}
