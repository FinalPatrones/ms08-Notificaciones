import { destinoValido } from './destino.js';

describe('destinoValido', () => {
  it('exige un correo en el canal correo', () => {
    expect(destinoValido('a@ejemplo.com', 'correo')).toBe(true);
    expect(destinoValido('+573001234567', 'correo')).toBe(false);
  });

  it('exige un teléfono E.164 en SMS y WhatsApp', () => {
    expect(destinoValido('+573001234567', 'whatsapp')).toBe(true);
    expect(destinoValido('a@ejemplo.com', 'sms')).toBe(false);
  });

  it('exige un chat_id en Telegram', () => {
    expect(destinoValido('987654321', 'telegram')).toBe(true);
    expect(destinoValido('+573001234567', 'telegram')).toBe(false);
    expect(destinoValido('-100123', 'telegram')).toBe(false);
    expect(destinoValido('a@ejemplo.com', 'telegram')).toBe(false);
  });

  it('acepta teléfono, correo o chat sin canal', () => {
    expect(destinoValido('+573001234567')).toBe(true);
    expect(destinoValido('a@ejemplo.com')).toBe(true);
    expect(destinoValido('987654321')).toBe(true);
    expect(destinoValido('abc')).toBe(false);
  });

  it('rechaza lo que no es texto', () => {
    expect(destinoValido(123, 'sms')).toBe(false);
  });
});
