/** Datos de apoyo de las pruebas (excluido de la cobertura). */
export const USUARIO = '0b6e2f7c-5a1d-4c3e-8f90-2d7a6b1c9e34';

export function sobre(tipo: string, datos: Record<string, unknown> = {}) {
  return {
    eventId: crypto.randomUUID(),
    tipo,
    version: 1,
    productor: 'ms04',
    ocurridoEn: '2026-11-09T14:31:02.418Z',
    ...datos,
  };
}
