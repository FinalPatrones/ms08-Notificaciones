import {
  URL_LOGO,
  correoCodigo,
  escaparHtml,
  textoCodigo,
} from './correo-codigo.js';

describe('correo del código de verificación', () => {
  const correo = correoCodigo('482913', 5);

  it('lleva el código, la vigencia y el trato formal en HTML y en texto', () => {
    expect(correo.asunto).toBe('Acciones UD: su código de verificación');
    for (const parte of [correo.html, correo.texto]) {
      expect(parte).toContain('482913');
      expect(parte).toContain('5 minutos');
    }
    expect(correo.html).toContain('Use el siguiente código');
    expect(correo.texto).toContain('Acciones UD nunca le pedirá este código');
  });

  it('es HTML de correo seguro: sin scripts, estilos en línea y el logo con texto alternativo', () => {
    expect(correo.html.startsWith('<!doctype html>')).toBe(true);
    expect(correo.html).not.toMatch(/<script|<form|<style|javascript:/i);
    expect(correo.html).toContain(`src="${URL_LOGO}"`);
    expect(correo.html).toContain('alt="Acciones UD"');
    expect(correo.html).toContain('#00d49a');
    expect(correo.html).toContain('#081512');
  });

  it('escapa lo que no sea un código limpio', () => {
    expect(escaparHtml(`<b>"x" & 'y'</b>`)).toBe(
      '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;',
    );
    expect(correoCodigo('<img>', 5).html).not.toContain('<img>');
  });

  it('el texto para SMS y WhatsApp es corto y formal', () => {
    expect(textoCodigo('123456', 5)).toBe(
      'Acciones UD: su código de verificación es 123456. Vence en 5 minutos. No lo comparta con nadie.',
    );
  });
});
