import {
  absoluto,
  cantidad,
  diaLargo,
  dinero,
  esCero,
  fechaHora,
  horaCorta,
  multiplicar,
  restar,
} from './formato.js';

describe('formato', () => {
  it('multiplica decimales sin float y redondea a 2 (half-up)', () => {
    expect(multiplicar('10', '228.41')).toBe('2284.10');
    expect(multiplicar('0.1', '0.2')).toBe('0.02');
    expect(multiplicar('3', '0.335')).toBe('1.01');
    expect(multiplicar('2.5', '-4.01')).toBe('-10.03');
  });

  it('resta y quita ceros sobrantes', () => {
    expect(restar('10', '4')).toBe('6');
    expect(restar('1.50', '0.25')).toBe('1.25');
  });

  it('valor absoluto y cero', () => {
    expect(absoluto('-150.00')).toBe('150.00');
    expect(absoluto('3')).toBe('3');
    expect(esCero('0.000')).toBe(true);
    expect(esCero('0.01')).toBe(false);
  });

  it('dinero en formato colombiano', () => {
    expect(dinero('1520.355')).toBe('US$ 1.520,36');
    expect(dinero('0.5')).toBe('US$ 0,50');
    expect(dinero('-1234567.8')).toBe('-US$ 1.234.567,80');
    expect(dinero('12', 'EUR')).toBe('EUR 12,00');
  });

  it('cantidades sin ceros sobrantes', () => {
    expect(cantidad('10')).toBe('10');
    expect(cantidad('2.50')).toBe('2,5');
    expect(cantidad('1500')).toBe('1.500');
  });

  it('fecha y hora en la zona del usuario con su abreviatura', () => {
    const texto = fechaHora('2026-11-09T14:31:00Z', 'America/Bogota');
    expect(texto).toContain('2026');
    expect(texto).toContain('9:31');
    expect(texto).toMatch(/GMT-5|COT/);
  });

  it('día civil largo sin desfase de zona', () => {
    expect(diaLargo('2026-11-26')).toBe('jueves, 26 de noviembre de 2026');
  });

  it('hora corta', () => {
    expect(horaCorta('09:30:00')).toBe('9:30');
    expect(horaCorta('13:00')).toBe('13:00');
  });
});
