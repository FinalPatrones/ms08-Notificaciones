import { leerConfiguracion } from './configuracion.js';

const CREDENCIALES = {
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'token',
};

describe('leerConfiguracion', () => {
  it('Telegram queda apagado salvo TELEGRAM_ACTIVO=true', () => {
    expect(leerConfiguracion({}).telegramActivo).toBe(false);
    expect(leerConfiguracion({ TELEGRAM_ACTIVO: 'false' }).telegramActivo).toBe(
      false,
    );
    const c = leerConfiguracion({
      TELEGRAM_ACTIVO: 'true',
      TELEGRAM_BOT_TOKEN: '123:abc',
      MS01_URL: 'http://otro:1',
    });
    expect(c.telegramActivo).toBe(true);
    expect(c.telegramBotToken).toBe('123:abc');
    expect(c.ms01Url).toBe('http://otro:1');
    expect(leerConfiguracion({}).ms01Url).toBeUndefined();
  });

  it('usa el modo simulado si no hay credenciales de Twilio', () => {
    expect(leerConfiguracion({}).modo).toBe('simulado');
  });

  it('usa Twilio si hay credenciales y no se pide un modo', () => {
    const c = leerConfiguracion({ ...CREDENCIALES, TWILIO_SMS_FROM: '+1555' });
    expect(c.modo).toBe('twilio');
    expect(c.twilioSmsFrom).toBe('+1555');
  });

  it('respeta NOTIFICACIONES_MODO=simulado aunque haya credenciales', () => {
    const c = leerConfiguracion({
      ...CREDENCIALES,
      NOTIFICACIONES_MODO: 'simulado',
    });
    expect(c.modo).toBe('simulado');
  });

  it('falla si se pide Twilio sin credenciales', () => {
    expect(() => leerConfiguracion({ NOTIFICACIONES_MODO: 'twilio' })).toThrow(
      /requiere TWILIO_ACCOUNT_SID/,
    );
  });

  it('falla con un modo desconocido', () => {
    expect(() => leerConfiguracion({ NOTIFICACIONES_MODO: 'correo' })).toThrow(
      /inválido/,
    );
  });

  it('trata los valores vacíos como ausentes', () => {
    const c = leerConfiguracion({
      TWILIO_ACCOUNT_SID: '  ',
      TWILIO_AUTH_TOKEN: '',
    });
    expect(c.modo).toBe('simulado');
    expect(c.twilioAccountSid).toBeUndefined();
  });

  it('habilita las pruebas solo con ENVIOS_PRUEBA_HABILITADOS=true', () => {
    expect(leerConfiguracion({}).pruebasHabilitadas).toBe(false);
    expect(
      leerConfiguracion({ ENVIOS_PRUEBA_HABILITADOS: '1' }).pruebasHabilitadas,
    ).toBe(false);
    expect(
      leerConfiguracion({ ENVIOS_PRUEBA_HABILITADOS: 'true' })
        .pruebasHabilitadas,
    ).toBe(true);
  });

  it('lee la llave y el remitente de Resend', () => {
    const c = leerConfiguracion({
      RESEND_API_KEY: 're_llave',
      RESEND_FROM: 'Acciones UD <no-reply@accionesud.online>',
    });
    expect(c.resendApiKey).toBe('re_llave');
    expect(c.resendFrom).toBe('Acciones UD <no-reply@accionesud.online>');
    expect(leerConfiguracion({}).resendApiKey).toBeUndefined();
  });
});
