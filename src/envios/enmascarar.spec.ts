import { enmascararDestino } from './enmascarar.js';

describe('enmascararDestino', () => {
  it('deja el indicativo y los últimos 4 dígitos', () => {
    expect(enmascararDestino('+573001234567')).toBe('+57******4567');
  });

  it('oculta por completo lo que no es E.164', () => {
    expect(enmascararDestino('3001234567')).toBe('***');
    expect(enmascararDestino('correo@ejemplo.com')).toBe('***');
  });
});
