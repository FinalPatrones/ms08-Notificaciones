import { CanalNoConfiguradoError, ProveedorError } from './canal.js';
import { type ClienteTwilio, TwilioCanal } from './twilio.canal.js';

function clienteFalso(create: ReturnType<typeof vi.fn>): ClienteTwilio {
  return { messages: { create } } as unknown as ClienteTwilio;
}

describe('TwilioCanal', () => {
  it('envía un SMS con el remitente configurado', async () => {
    const create = vi.fn().mockResolvedValue({ sid: 'SM1' });
    const canal = new TwilioCanal('sms', clienteFalso(create), '+15550001111');

    const resultado = await canal.enviar('+573001234567', 'hola');

    expect(create).toHaveBeenCalledWith({
      to: '+573001234567',
      from: '+15550001111',
      body: 'hola',
    });
    expect(resultado).toEqual({ proveedorId: 'SM1', simulado: false });
  });

  it('antepone whatsapp: en origen y destino sin duplicarlo', async () => {
    const create = vi.fn().mockResolvedValue({ sid: 'SM2' });
    const canal = new TwilioCanal(
      'whatsapp',
      clienteFalso(create),
      'whatsapp:+14155238886',
    );

    await canal.enviar('+573001234567', 'hola');

    expect(create).toHaveBeenCalledWith({
      to: 'whatsapp:+573001234567',
      from: 'whatsapp:+14155238886',
      body: 'hola',
    });
  });

  it('exige el remitente antes de llamar a Twilio', async () => {
    const create = vi.fn();
    const canal = new TwilioCanal('sms', clienteFalso(create), undefined);

    await expect(canal.enviar('+573001234567', 'hola')).rejects.toBeInstanceOf(
      CanalNoConfiguradoError,
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('traduce el error de Twilio a ProveedorError con su código', async () => {
    const create = vi
      .fn()
      .mockRejectedValue({ code: 21608, message: 'número no verificado' });
    const canal = new TwilioCanal('sms', clienteFalso(create), '+15550001111');

    const error = await canal
      .enviar('+573001234567', 'hola')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProveedorError);
    expect((error as ProveedorError).codigoProveedor).toBe(21608);
    expect((error as ProveedorError).message).toContain('21608');
  });
});
