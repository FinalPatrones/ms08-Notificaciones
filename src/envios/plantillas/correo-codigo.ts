/**
 * Correo del código de verificación (MFA y verificación de contacto) con la
 * identidad visual de Acciones UD: franja verde oscuro con el logo, cuerpo claro
 * y formal, y el código destacado en el verde de la marca.
 *
 * HTML de correo: tablas y estilos en línea (Gmail y Outlook ignoran <style> y
 * flexbox), ancho máximo de 560 px, sin scripts ni formularios, y una versión en
 * texto plano para los clientes que no muestran HTML. El logo se carga del sitio
 * público; si el cliente bloquea imágenes queda su texto alternativo.
 */

export const URL_LOGO = 'https://accionesud.online/logo.png';
export const URL_SITIO = 'https://accionesud.online';

export const COLOR = {
  marca: '#081512',
  marcaTexto: '#f5fff9',
  verde: '#00d49a',
  verdeOscuro: '#0b7a5a',
  verdeSuave: '#e9fbf4',
  fondo: '#eef3f1',
  tarjeta: '#ffffff',
  texto: '#1f2a26',
  textoSuave: '#5b6b65',
  borde: '#dde6e2',
} as const;

export const FUENTE = "'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO = "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace";

export interface CorreoCodigo {
  asunto: string;
  texto: string;
  html: string;
}

/** Escapa lo que viene de afuera antes de ponerlo en el HTML. */
export function escaparHtml(valor: string): string {
  return valor
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Texto de los canales que no son correo (SMS, WhatsApp) y alternativa del correo. */
export function textoCodigo(codigo: string, minutos: number): string {
  return (
    `Acciones UD: su código de verificación es ${codigo}. ` +
    `Vence en ${minutos} minutos. No lo comparta con nadie.`
  );
}

export function correoCodigo(codigo: string, minutos: number): CorreoCodigo {
  const c = escaparHtml(codigo);
  const asunto = 'Acciones UD: su código de verificación';
  const texto = [
    'Acciones UD',
    '',
    'Su código de verificación es:',
    '',
    `    ${codigo}`,
    '',
    `Vence en ${minutos} minutos y sirve una sola vez.`,
    '',
    'Si usted no intentó ingresar ni realizar una operación, ignore este correo y cambie su contraseña.',
    'Acciones UD nunca le pedirá este código por teléfono, chat ni correo.',
    '',
    `${URL_SITIO}`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${asunto}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLOR.fondo};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${COLOR.fondo};">Su código vence en ${minutos} minutos. No lo comparta.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLOR.fondo};">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border-collapse:separate;">
        <tr>
          <td style="background-color:${COLOR.marca};border-radius:12px 12px 0 0;padding:22px 32px;border-bottom:3px solid ${COLOR.verde};">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="vertical-align:middle;padding-right:14px;">
                  <img src="${URL_LOGO}" width="40" height="42" alt="Acciones UD" style="display:block;border:0;outline:none;">
                </td>
                <td style="vertical-align:middle;font-family:${FUENTE};">
                  <div style="font-size:18px;font-weight:700;letter-spacing:0.2px;color:${COLOR.marcaTexto};">Acciones UD</div>
                  <div style="font-size:12px;color:${COLOR.verde};letter-spacing:0.4px;">Plataforma de inversión bursátil</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background-color:${COLOR.tarjeta};padding:36px 32px 28px;font-family:${FUENTE};color:${COLOR.texto};border-left:1px solid ${COLOR.borde};border-right:1px solid ${COLOR.borde};">
            <h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;font-weight:700;color:${COLOR.texto};">Código de verificación</h1>
            <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:${COLOR.textoSuave};">Use el siguiente código para confirmar su identidad en Acciones UD.</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" style="background-color:${COLOR.verdeSuave};border:1px solid ${COLOR.verde};border-radius:10px;padding:22px 12px;">
                  <div style="font-family:${MONO};font-size:34px;line-height:1;font-weight:700;letter-spacing:10px;color:${COLOR.marca};">${c}</div>
                </td>
              </tr>
            </table>
            <p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:${COLOR.texto};">Este código vence en <strong>${minutos} minutos</strong> y solo puede usarse una vez.</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
              <tr>
                <td style="border-left:3px solid ${COLOR.verdeOscuro};padding:2px 0 2px 14px;font-size:13px;line-height:1.6;color:${COLOR.textoSuave};">
                  <strong style="color:${COLOR.texto};">Por su seguridad:</strong> no comparta este código con nadie. Acciones UD nunca se lo pedirá por teléfono, chat ni correo. Si usted no intentó ingresar ni realizar una operación, ignore este mensaje y cambie su contraseña.
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background-color:${COLOR.tarjeta};border:1px solid ${COLOR.borde};border-top:1px solid ${COLOR.borde};border-radius:0 0 12px 12px;padding:18px 32px;font-family:${FUENTE};font-size:12px;line-height:1.6;color:${COLOR.textoSuave};">
            Este es un mensaje automático; por favor no lo responda.<br>
            Acciones UD · Universidad Distrital Francisco José de Caldas · <a href="${URL_SITIO}" style="color:${COLOR.verdeOscuro};text-decoration:none;">accionesud.online</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { asunto, texto, html };
}
