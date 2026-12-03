import {
  BadGatewayException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BuzonSimulado } from './canales/buzon-simulado.js';
import {
  type Canal,
  type CanalEnvio,
  CanalNoConfiguradoError,
  ProveedorError,
} from './canales/canal.js';
import type { ConfiguracionEnvios } from './configuracion.js';
import { EnviosService, parrafosDe } from './envios.service.js';

function canalFalso(canal: Canal, enviar = vi.fn()): CanalEnvio {
  return { canal, enviar };
}

function configuracion(
  pruebasHabilitadas = true,
  modo: ConfiguracionEnvios['modo'] = 'twilio',
): ConfiguracionEnvios {
  return {
    modo,
    pruebasHabilitadas,
    telegramActivo: false,
  };
}

describe('EnviosService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('envía el código MFA con su vigencia y enmascara el destino', async () => {
    const enviar = vi
      .fn()
      .mockResolvedValue({ proveedorId: 'SM1', simulado: false });
    const servicio = new EnviosService(
      [canalFalso('sms', enviar)],
      configuracion(),
      new BuzonSimulado(),
    );

    const resultado = await servicio.enviarMfa({
      destino: '+573001234567',
      codigo: '123456',
      canal: 'sms',
    });

    // Por SMS solo va el texto, formal y sin asunto ni HTML.
    expect(enviar).toHaveBeenCalledWith(
      '+573001234567',
      expect.stringContaining('123456'),
      undefined,
      undefined,
    );
    expect(enviar.mock.calls[0][1]).toContain('5 minutos');
    expect(enviar.mock.calls[0][1]).toContain('su código');
    expect(resultado).toMatchObject({
      tipo: 'mfa',
      canal: 'sms',
      destino: '+57******4567',
      estado: 'aceptado',
      proveedorId: 'SM1',
    });
    expect(resultado.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('por correo envía el código con la plantilla HTML y su alternativa en texto', async () => {
    const enviar = vi
      .fn()
      .mockResolvedValue({ proveedorId: 're_1', simulado: false });
    const servicio = new EnviosService(
      [canalFalso('correo', enviar)],
      configuracion(),
      new BuzonSimulado(),
    );

    await servicio.enviarMfa({
      destino: 'ana@ejemplo.com',
      codigo: '482913',
      canal: 'correo',
    });

    const [destino, texto, asunto, html] = enviar.mock.calls[0] as string[];
    expect(destino).toBe('ana@ejemplo.com');
    expect(asunto).toBe('Acciones UD: su código de verificación');
    expect(texto).toContain('482913');
    expect(html).toContain('482913');
    expect(html).toContain('<!doctype html>');
  });

  it('nunca escribe el código MFA en los logs', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const servicio = new EnviosService(
      [
        canalFalso(
          'sms',
          vi.fn().mockResolvedValue({ proveedorId: 'SM1', simulado: false }),
        ),
      ],
      configuracion(),
      new BuzonSimulado(),
    );

    await servicio.enviarMfa({
      destino: '+573001234567',
      codigo: '987654',
      canal: 'sms',
    });

    const escrito = log.mock.calls.flat().join(' ');
    expect(escrito).not.toContain('987654');
    expect(escrito).not.toContain('+573001234567');
  });

  it('marca como simulado lo que envía el canal simulado', async () => {
    const servicio = new EnviosService(
      [
        canalFalso(
          'whatsapp',
          vi.fn().mockResolvedValue({ proveedorId: 'SIM-1', simulado: true }),
        ),
      ],
      configuracion(),
      new BuzonSimulado(),
    );

    const resultado = await servicio.enviarPrueba({
      destino: '+573001234567',
      canal: 'whatsapp',
    });

    expect(resultado.estado).toBe('simulado');
    expect(resultado.tipo).toBe('prueba');
  });

  it('usa el mensaje de la prueba cuando viene', async () => {
    const enviar = vi
      .fn()
      .mockResolvedValue({ proveedorId: 'SM1', simulado: false });
    const servicio = new EnviosService(
      [canalFalso('sms', enviar)],
      configuracion(),
      new BuzonSimulado(),
    );

    await servicio.enviarPrueba({
      destino: '+573001234567',
      canal: 'sms',
      mensaje: 'Hola equipo',
    });

    expect(enviar).toHaveBeenCalledWith(
      '+573001234567',
      'Hola equipo',
      'Acciones UD: mensaje de prueba',
      undefined,
    );
  });

  it('envía bajo demanda por correo con el asunto del llamador', async () => {
    const enviar = vi
      .fn()
      .mockResolvedValue({ proveedorId: 're_1', simulado: false });
    const servicio = new EnviosService(
      [canalFalso('correo', enviar)],
      configuracion(),
      new BuzonSimulado(),
    );

    const resultado = await servicio.enviarBajoDemanda({
      canal: 'correo',
      destino: 'inversionista@ejemplo.com',
      mensaje: 'Tu reporte está listo',
      asunto: 'Reporte mensual',
    });

    // Por correo va con la plantilla HTML de los avisos; el texto queda como alternativa.
    expect(enviar).toHaveBeenCalledWith(
      'inversionista@ejemplo.com',
      'Tu reporte está listo',
      'Reporte mensual',
      expect.stringContaining('Plataforma de inversión bursátil'),
    );
    const html = enviar.mock.calls[0][3] as string;
    expect(html).toContain('<h1');
    expect(html).toContain('Reporte mensual</h1>');
    expect(html).toContain('Tu reporte está listo');
    expect(html).not.toContain('Ver en Acciones UD');
    expect(resultado).toMatchObject({
      tipo: 'demanda',
      canal: 'correo',
      destino: 'in***@ejemplo.com',
      estado: 'aceptado',
      proveedorId: 're_1',
    });
  });

  it('el correo bajo demanda usa el título, los párrafos y el botón del llamador', async () => {
    const enviar = vi
      .fn()
      .mockResolvedValue({ proveedorId: 're_2', simulado: false });
    const servicio = new EnviosService(
      [canalFalso('correo', enviar)],
      configuracion(),
      new BuzonSimulado(),
    );

    await servicio.enviarBajoDemanda({
      canal: 'correo',
      destino: 'inversionista@ejemplo.com',
      mensaje:
        'Hola, Ana.\n\nCompras: USD 1.200,00\nVentas: USD 300,00\n\n<script>x</script>',
      asunto: 'Acciones UD: su reporte mensual',
      titulo: 'Su reporte mensual de noviembre de 2026',
      enlace: '/app/reportes',
    });

    const html = enviar.mock.calls[0][3] as string;
    expect(html).toContain('Su reporte mensual de noviembre de 2026</h1>');
    // Cada bloque es un párrafo y los saltos simples se conservan.
    expect(html.match(/<p style=/g)).toHaveLength(3);
    expect(html).toContain('Compras: USD 1.200,00<br>Ventas: USD 300,00');
    expect(html).toContain('href="https://accionesud.online/app/reportes"');
    expect(html).toContain('Ver en Acciones UD');
    // Lo que manda el llamador se escapa.
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('separa los párrafos por líneas en blanco', () => {
    expect(parrafosDe('uno\n\n  \ndos\ntres\r\n\r\ncuatro')).toEqual([
      'uno',
      'dos\ntres',
      'cuatro',
    ]);
  });

  it('envía bajo demanda por WhatsApp sin asunto', async () => {
    const enviar = vi
      .fn()
      .mockResolvedValue({ proveedorId: 'SM9', simulado: false });
    const servicio = new EnviosService(
      [canalFalso('whatsapp', enviar)],
      configuracion(false),
      new BuzonSimulado(),
    );

    const resultado = await servicio.enviarBajoDemanda({
      canal: 'whatsapp',
      destino: '+573001234567',
      mensaje: 'Tu orden fue ejecutada',
    });

    expect(enviar).toHaveBeenCalledWith(
      '+573001234567',
      'Tu orden fue ejecutada',
      undefined,
      undefined,
    );
    expect(resultado.tipo).toBe('demanda');
  });

  it('responde 404 en las pruebas si están deshabilitadas', () => {
    const enviar = vi.fn();
    const servicio = new EnviosService(
      [canalFalso('sms', enviar)],
      configuracion(false),
      new BuzonSimulado(),
    );

    expect(() =>
      servicio.enviarPrueba({ destino: '+573001234567', canal: 'sms' }),
    ).toThrow(NotFoundException);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('responde 503 si el canal no existe', async () => {
    const servicio = new EnviosService(
      [],
      configuracion(),
      new BuzonSimulado(),
    );

    await expect(
      servicio.enviarMfa({
        destino: '+573001234567',
        codigo: '123456',
        canal: 'sms',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('responde 503 si al canal le falta configuración', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const servicio = new EnviosService(
      [
        canalFalso(
          'sms',
          vi
            .fn()
            .mockRejectedValue(
              new CanalNoConfiguradoError('sms', 'falta TWILIO_SMS_FROM'),
            ),
        ),
      ],
      configuracion(),
      new BuzonSimulado(),
    );

    await expect(
      servicio.enviarPrueba({ destino: '+573001234567', canal: 'sms' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('responde 502 con el código del proveedor si este rechaza', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const servicio = new EnviosService(
      [
        canalFalso(
          'sms',
          vi
            .fn()
            .mockRejectedValue(new ProveedorError('sms', 21608, 'rechazado')),
        ),
      ],
      configuracion(),
      new BuzonSimulado(),
    );

    const error = await servicio
      .enviarPrueba({ destino: '+573001234567', canal: 'sms' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BadGatewayException);
    expect((error as BadGatewayException).getResponse()).toMatchObject({
      codigoProveedor: 21608,
    });
  });

  it('propaga los errores inesperados', async () => {
    const servicio = new EnviosService(
      [canalFalso('sms', vi.fn().mockRejectedValue(new TypeError('x')))],
      configuracion(),
      new BuzonSimulado(),
    );

    await expect(
      servicio.enviarPrueba({ destino: '+573001234567', canal: 'sms' }),
    ).rejects.toBeInstanceOf(TypeError);
  });

  describe('listarSimulados', () => {
    const mensaje = {
      proveedorId: 'SIM-1',
      canal: 'sms' as const,
      destino: '+573001234567',
      texto: 'código 123456',
      enviadoEn: '2026-10-25T00:00:00.000Z',
    };

    it('devuelve el buzón en modo simulado con pruebas habilitadas', () => {
      const buzon = new BuzonSimulado();
      buzon.guardar(mensaje);
      buzon.guardar({
        ...mensaje,
        proveedorId: 'SIM-2',
        destino: '+15550001111',
      });
      const servicio = new EnviosService(
        [],
        configuracion(true, 'simulado'),
        buzon,
      );

      expect(servicio.listarSimulados().map((m) => m.proveedorId)).toEqual([
        'SIM-2',
        'SIM-1',
      ]);
      expect(servicio.listarSimulados('+573001234567')).toEqual([mensaje]);
    });

    it('responde 404 en modo twilio', () => {
      const servicio = new EnviosService(
        [],
        configuracion(true, 'twilio'),
        new BuzonSimulado(),
      );
      expect(() => servicio.listarSimulados()).toThrow(NotFoundException);
    });

    it('responde 404 con las pruebas deshabilitadas', () => {
      const servicio = new EnviosService(
        [],
        configuracion(false, 'simulado'),
        new BuzonSimulado(),
      );
      expect(() => servicio.listarSimulados()).toThrow(NotFoundException);
    });
  });
});
