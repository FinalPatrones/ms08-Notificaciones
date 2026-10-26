/** Deja visibles el "+" con los 2 primeros dígitos y los últimos 4 dígitos: +57******4567. */
export function enmascararDestino(destino: string): string {
  const coincidencia = /^(\+\d{2})(\d*)(\d{4})$/.exec(destino);
  if (!coincidencia) {
    return '***';
  }
  const [, indicativo, medio, final] = coincidencia;
  return `${indicativo}${'*'.repeat(medio.length)}${final}`;
}
