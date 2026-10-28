/**
 * Teléfono: deja el "+" con los 2 primeros dígitos y los últimos 4: +57******4567.
 * Correo: deja las 2 primeras letras del usuario y el dominio: dm***@gmail.com.
 */
export function enmascararDestino(destino: string): string {
  const correo = /^([^@\s]{1,2})[^@\s]*@([^@\s]+)$/.exec(destino);
  if (correo) {
    return `${correo[1]}***@${correo[2]}`;
  }
  const coincidencia = /^(\+\d{2})(\d*)(\d{4})$/.exec(destino);
  if (!coincidencia) {
    return '***';
  }
  const [, indicativo, medio, final] = coincidencia;
  return `${indicativo}${'*'.repeat(medio.length)}${final}`;
}
