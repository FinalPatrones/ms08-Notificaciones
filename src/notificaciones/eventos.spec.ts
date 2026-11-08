import {
  EventoInvalidoError,
  canalesPara,
  decimal,
  decimalOpcional,
  leerEvento,
  leerPreferencias,
  texto,
  textoOpcional,
  uuid,
} from './eventos.js';
import { USUARIO, sobre } from './eventos-prueba.js';

describe('eventos', () => {
  it('lee un evento válido', () => {
    const e = leerEvento(Buffer.from(JSON.stringify(sobre('OrdenEjecutada'))));
    expect(e.tipo).toBe('OrdenEjecutada');
  });

  it.each([
    ['no JSON', '{'],
    ['un arreglo', '[]'],
    ['sin eventId', JSON.stringify({ tipo: 'X', ocurridoEn: '2026-01-01' })],
    [
      'sin tipo',
      JSON.stringify({
        eventId: crypto.randomUUID(),
        ocurridoEn: '2026-01-01',
      }),
    ],
    [
      'fecha inválida',
      JSON.stringify({
        eventId: crypto.randomUUID(),
        tipo: 'X',
        ocurridoEn: 'ayer',
      }),
    ],
  ])('rechaza %s', (_caso, cuerpo) => {
    expect(() => leerEvento(cuerpo)).toThrow(EventoInvalidoError);
  });

  it('lee campos con validación', () => {
    const e = leerEvento(
      JSON.stringify(
        sobre('X', {
          usuarioId: USUARIO.toUpperCase(),
          ticker: 'AAPL',
          monto: '-150.00',
          numero: 3,
          nulo: null,
        }),
      ),
    );
    expect(uuid(e, 'usuarioId')).toBe(USUARIO);
    expect(texto(e, 'ticker')).toBe('AAPL');
    expect(textoOpcional(e, 'falta')).toBeUndefined();
    expect(decimal(e, 'monto')).toBe('-150.00');
    expect(decimal(e, 'numero')).toBe('3');
    expect(decimalOpcional(e, 'nulo')).toBeUndefined();
    expect(() => texto(e, 'falta')).toThrow(EventoInvalidoError);
    expect(() => uuid(e, 'ticker')).toThrow(EventoInvalidoError);
    expect(() => decimal(e, 'ticker')).toThrow(EventoInvalidoError);
  });

  it('replica E02 y descarta canales desconocidos', () => {
    const e = leerEvento(
      JSON.stringify(
        sobre('PreferenciasActualizadas', {
          usuarioId: USUARIO,
          notificaciones: [
            { evento: 'ORDEN_EJECUTADA', canales: ['EMAIL', 'PALOMA'] },
            { evento: 'ALERTA_PRECIO', canales: [] },
            'basura',
          ],
          interesesMercado: ['NYSE', 3],
        }),
      ),
    );
    const p = leerPreferencias(e);
    expect(p.notificaciones).toEqual([
      { evento: 'ORDEN_EJECUTADA', canales: ['EMAIL'] },
      { evento: 'ALERTA_PRECIO', canales: [] },
    ]);
    expect(p.interesesMercado).toEqual(['NYSE']);
    expect(canalesPara(p, 'ORDEN_EJECUTADA')).toEqual(['EMAIL']);
    expect(canalesPara(p, 'ALERTA_PRECIO')).toEqual([]);
    expect(canalesPara(p, 'MERCADO_CIERRE')).toEqual([]);
  });

  it('sin preferencias rige el correo para todo', () => {
    expect(canalesPara(undefined, 'SALDO_ACTUALIZADO')).toEqual(['EMAIL']);
  });

  it('E02 sin notificaciones es inválido', () => {
    const e = leerEvento(
      JSON.stringify(sobre('PreferenciasActualizadas', { usuarioId: USUARIO })),
    );
    expect(() => leerPreferencias(e)).toThrow(EventoInvalidoError);
  });
});
