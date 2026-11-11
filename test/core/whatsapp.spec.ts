import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { WhatsAppService, normalizarTelefonoAR } from '../../src/app/core/pedido/whatsapp.service';
import { crearEntorno, environment, instalarNavegador } from '../ayuda';

describe('normalizarTelefonoAR', () => {
  const casos: [string, string][] = [
    ['381 555-1234', '5493815551234'],
    ['3815551234', '5493815551234'],
    ['0381 555-1234', '5493815551234'],
    ['+54 9 381 555 1234', '5493815551234'],
    ['54 381 5551234', '5493815551234'],          // le falta el 9
    ['5493815551234', '5493815551234'],
    ['0381 15 555-1234', '5493815551234'],         // formato viejo con el 15
    ['381 15 5551234', '5493815551234'],
    ['011 15 4444-5555', '5491144445555'],         // Buenos Aires (área de 2 dígitos)
    ['11 4444 5555', '5491144445555'],
  ];
  for (const [entrada, esperado] of casos) {
    it(`"${entrada}" → ${esperado}`, () => assert.equal(normalizarTelefonoAR(entrada), esperado));
  }

  it('no toca un número que simplemente contiene "15" dentro de los 10 dígitos', () => {
    assert.equal(normalizarTelefonoAR('3815151234'), '5493815151234');
  });
});

describe('WhatsAppService', () => {
  let nav: ReturnType<typeof instalarNavegador>;
  beforeEach(() => {
    nav = instalarNavegador();
    environment.whatsappLocal = '5493810000000';
  });

  it('enlace codifica el mensaje y usa el número del local', () => {
    const w = crearEntorno().crear(WhatsAppService);
    assert.equal(w.enlace('Hola & chau'), 'https://wa.me/5493810000000?text=Hola%20%26%20chau');
  });

  it('enlaceACliente normaliza el teléfono del cliente', () => {
    const w = crearEntorno().crear(WhatsAppService);
    assert.equal(w.enlaceACliente('381 555-1234', 'Hola'), 'https://wa.me/5493815551234?text=Hola');
  });

  it('abrirChat abre una pestaña nueva y corta el vínculo con el opener', () => {
    const w = crearEntorno().crear(WhatsAppService);
    assert.equal(w.abrirChat('hola'), true);
    assert.equal(nav.navegador.abiertos.length, 1);
    assert.match(nav.navegador.abiertos[0], /^https:\/\/wa\.me\/5493810000000\?text=hola$/);
    assert.equal(nav.navegador.href, '');
  });

  it('si el navegador bloquea el popup, navega en la misma pestaña', () => {
    nav.navegador.bloquearPopups = true;
    const w = crearEntorno().crear(WhatsAppService);
    w.abrirChat('hola');
    assert.match(nav.navegador.href, /^https:\/\/wa\.me\/5493810000000\?text=hola$/);
  });
});
