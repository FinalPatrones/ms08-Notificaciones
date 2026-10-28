import { enmascararDestino } from './enmascarar.js';

describe('enmascararDestino', () => {
  it('deja el indicativo y los últimos 4 dígitos', () => {
    expect(enmascararDestino('+573001234567')).toBe('+57******4567');
  });

  it('deja las 2 primeras letras y el dominio de un correo', () => {
    expect(enmascararDestino('correo@ejemplo.com')).toBe('co***@ejemplo.com');
    expect(enmascararDestino('a@ejemplo.com')).toBe('a***@ejemplo.com');
  });

  it('oculta por completo lo que no es E.164 ni correo', () => {
    expect(enmascararDestino('3001234567')).toBe('***');
    expect(enmascararDestino('a@b@c')).toBe('***');
  });
});
