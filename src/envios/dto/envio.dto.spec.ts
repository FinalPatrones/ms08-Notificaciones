import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EnvioDto, LARGO_MAXIMO_MENSAJE } from './envio.dto.js';
import { FiltroSimuladosDto } from './filtro-simulados.dto.js';

async function errores<T extends object>(
  clase: new () => T,
  cuerpo: object,
): Promise<string[]> {
  const resultado = await validate(plainToInstance(clase, cuerpo));
  return resultado.flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('EnvioDto', () => {
  it('acepta un correo con asunto', async () => {
    expect(
      await errores(EnvioDto, {
        canal: 'correo',
        destino: 'a@ejemplo.com',
        asunto: 'Hola',
        mensaje: 'Hola Mundo',
      }),
    ).toEqual([]);
  });

  it('exige asunto en el correo pero no en WhatsApp', async () => {
    expect(
      await errores(EnvioDto, {
        canal: 'correo',
        destino: 'a@ejemplo.com',
        mensaje: 'x',
      }),
    ).not.toEqual([]);
    expect(
      await errores(EnvioDto, {
        canal: 'whatsapp',
        destino: '+573001234567',
        mensaje: 'x',
      }),
    ).toEqual([]);
  });

  it('explica qué destino espera cada canal', async () => {
    expect(
      await errores(EnvioDto, {
        canal: 'correo',
        destino: '+573001234567',
        asunto: 'x',
        mensaje: 'x',
      }),
    ).toContain('destino debe ser un correo electrónico');
    expect(
      await errores(EnvioDto, {
        canal: 'sms',
        destino: 'a@ejemplo.com',
        mensaje: 'x',
      }),
    ).toContain(
      'destino debe ser un teléfono en formato E.164 (+573001234567)',
    );
  });

  it(`limita el mensaje a ${LARGO_MAXIMO_MENSAJE} caracteres`, async () => {
    expect(
      await errores(EnvioDto, {
        canal: 'sms',
        destino: '+573001234567',
        mensaje: 'x'.repeat(LARGO_MAXIMO_MENSAJE + 1),
      }),
    ).not.toEqual([]);
  });
});

describe('FiltroSimuladosDto', () => {
  it('acepta teléfono, correo o chat y rechaza lo demás', async () => {
    expect(await errores(FiltroSimuladosDto, {})).toEqual([]);
    expect(
      await errores(FiltroSimuladosDto, { destino: 'a@ejemplo.com' }),
    ).toEqual([]);
    expect(await errores(FiltroSimuladosDto, { destino: 'abc' })).toContain(
      'destino debe ser un teléfono en formato E.164 (+573001234567), un correo o un chat de Telegram',
    );
  });
});
