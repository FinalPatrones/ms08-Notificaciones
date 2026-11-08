import { Module } from '@nestjs/common';
import { BotTelegram } from '../telegram/bot-telegram.js';
import twilio from 'twilio';
import { BuzonSimulado } from './canales/buzon-simulado.js';
import { CANALES, type CanalEnvio, CANALES_ENVIO } from './canales/canal.js';
import { ResendCanal } from './canales/resend.canal.js';
import { SimuladoCanal } from './canales/simulado.canal.js';
import { TelegramCanal } from './canales/telegram.canal.js';
import {
  CLIENTE_TWILIO,
  type ClienteTwilio,
  TwilioCanal,
} from './canales/twilio.canal.js';
import {
  CONFIGURACION_ENVIOS,
  type ConfiguracionEnvios,
  leerConfiguracion,
} from './configuracion.js';
import { EnviosController } from './envios.controller.js';
import { EnviosService } from './envios.service.js';

@Module({
  controllers: [EnviosController],
  // ms08 envía los avisos de eventos (NotificacionesModule) por los mismos canales.
  exports: [CANALES_ENVIO, CONFIGURACION_ENVIOS],
  providers: [
    EnviosService,
    BuzonSimulado,
    { provide: CONFIGURACION_ENVIOS, useFactory: () => leerConfiguracion() },
    {
      provide: CLIENTE_TWILIO,
      inject: [CONFIGURACION_ENVIOS],
      useFactory: (c: ConfiguracionEnvios): ClienteTwilio | null =>
        c.modo === 'twilio'
          ? twilio(c.twilioAccountSid, c.twilioAuthToken)
          : null,
    },
    {
      provide: CANALES_ENVIO,
      inject: [CONFIGURACION_ENVIOS, CLIENTE_TWILIO, BuzonSimulado],
      useFactory: (
        c: ConfiguracionEnvios,
        cliente: ClienteTwilio | null,
        buzon: BuzonSimulado,
      ): CanalEnvio[] =>
        c.modo === 'twilio' && cliente
          ? [
              new TwilioCanal('sms', cliente, c.twilioSmsFrom),
              new TwilioCanal('whatsapp', cliente, c.twilioWhatsappFrom),
              new ResendCanal(c.resendApiKey, c.resendFrom),
              new TelegramCanal(
                c.telegramActivo ? c.telegramBotToken : undefined,
              ),
            ]
          : CANALES.map((canal) => new SimuladoCanal(canal, buzon)),
    },
    {
      provide: BotTelegram,
      inject: [CONFIGURACION_ENVIOS],
      useFactory: (c: ConfiguracionEnvios) => new BotTelegram(c),
    },
  ],
})
export class EnviosModule {}
