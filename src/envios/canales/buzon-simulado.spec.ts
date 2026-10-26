import { BuzonSimulado } from './buzon-simulado.js';
import { SimuladoCanal } from './simulado.canal.js';

describe('BuzonSimulado', () => {
  it('guarda lo que envía el canal simulado, del más reciente al más antiguo', async () => {
    const buzon = new BuzonSimulado();
    const canal = new SimuladoCanal('sms', buzon);

    const primero = await canal.enviar('+573001234567', 'uno');
    await canal.enviar('+573001234567', 'dos');

    const mensajes = buzon.listar('+573001234567');
    expect(mensajes.map((m) => m.texto)).toEqual(['dos', 'uno']);
    expect(mensajes[1].proveedorId).toBe(primero.proveedorId);
    expect(mensajes[1].canal).toBe('sms');
  });

  it('conserva como máximo CAPACIDAD mensajes', () => {
    const buzon = new BuzonSimulado();
    for (let i = 0; i < BuzonSimulado.CAPACIDAD + 5; i++) {
      buzon.guardar({
        proveedorId: `SIM-${i}`,
        canal: 'sms',
        destino: '+573001234567',
        texto: `${i}`,
        enviadoEn: '',
      });
    }

    const mensajes = buzon.listar();
    expect(mensajes).toHaveLength(BuzonSimulado.CAPACIDAD);
    expect(mensajes[0].texto).toBe(`${BuzonSimulado.CAPACIDAD + 4}`);
  });

  it('el canal simulado funciona sin buzón', async () => {
    const resultado = await new SimuladoCanal('whatsapp').enviar(
      '+573001234567',
      'hola',
    );
    expect(resultado.simulado).toBe(true);
  });
});
