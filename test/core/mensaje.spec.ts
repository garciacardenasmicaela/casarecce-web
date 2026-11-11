import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DatosPedido, ResumenPedido } from '../../src/app/core/models';
import { PedidoMensajeBuilder } from '../../src/app/core/pedido/pedido-mensaje.builder';
import { PRODUCTOS_MOCK } from '../../src/app/core/data/mock-data';
import { crearEntorno } from '../ayuda';

const datos: DatosPedido = {
  nombre: 'Ana Pérez', whatsapp: '381 555-1234', email: 'ana@correo.com', cuando: 'Para hoy',
  entrega: 'retiro', pago: 'transferencia', efectivoCon: '', notas: '',
};
const resumen = (extra: Partial<ResumenPedido> = {}): ResumenPedido => ({
  numero: 'ABC234', fecha: new Date(2026, 0, 5, 18, 30), items: [{ producto: PRODUCTOS_MOCK[0], cantidad: 2 }],
  subtotal: 18400, descuento: 0, total: 18400, descuentoAplicado: false, codigoDescuento: null, localCerrado: false, ...extra,
});
const construir = (d = datos, r = resumen()) => crearEntorno().crear(PedidoMensajeBuilder).construir(d, r);

describe('PedidoMensajeBuilder', () => {
  it('arma todas las secciones en orden', () => {
    const m = construir();
    const orden = ['NUEVO PEDIDO', 'CLIENTE', 'PEDIDO', 'TOTAL', 'ENTREGA', 'PAGO'].map(t => m.indexOf(`*${t}`));
    assert.ok(orden.every(i => i >= 0), 'faltan secciones');
    assert.deepEqual([...orden].sort((a, b) => a - b), orden);
  });

  it('muestra número, cliente, ítems y total', () => {
    const m = construir();
    assert.match(m, /Pedido N° \*ABC234\*/);
    assert.match(m, /Nombre: Ana Pérez/);
    assert.match(m, /\*2 x Sorrentinos de Ternera Braseada y Albahaca\*/);
    assert.match(m, /\*TOTAL A PAGAR: \$\s?18\.400\*/);
  });

  it('el encabezado incluye día y hora en español', () => {
    assert.match(construir(), /Lunes, 05\/01\/2026 · 18:30 hs/i);
  });

  it('sin email dice "No especificado"', () => {
    assert.match(construir({ ...datos, email: '' }), /Email: No especificado/);
  });

  it('incluye el descuento y el código formateado solo si se aplicó', () => {
    assert.doesNotMatch(construir(), /Descuento/);
    const m = construir(datos, resumen({ descuentoAplicado: true, descuento: 1840, total: 16560, codigoDescuento: 'ABCDEFGH' }));
    assert.match(m, /Descuento 10% primera compra \(código ABCD-EFGH\): -\$\s?1\.840/);
  });

  it('Uber Flash avisa que el envío corre por cuenta del cliente', () => {
    assert.match(construir({ ...datos, entrega: 'uber_flash' }), /El envío corre por cuenta del cliente/);
    assert.doesNotMatch(construir(), /por cuenta del cliente/);
  });

  it('efectivo muestra "Abona con"; transferencia pide Alias/CBU', () => {
    assert.match(construir({ ...datos, pago: 'efectivo', efectivoCon: '$20.000' }), /Abona con: \$20\.000/);
    assert.doesNotMatch(construir({ ...datos, pago: 'efectivo', efectivoCon: '' }), /Abona con/);
    assert.match(construir(), /Pasar Alias\/CBU para transferir \$\s?18\.400/);
  });

  it('avisa si el pedido llega con el local cerrado', () => {
    assert.match(construir(datos, resumen({ localCerrado: true })), /con el local cerrado/);
  });

  it('las aclaraciones solo aparecen si hay notas', () => {
    assert.doesNotMatch(construir(), /ACLARACIONES/);
    assert.match(construir({ ...datos, notas: 'Sin albahaca' }), /\*ACLARACIONES\*\nSin albahaca/);
  });

  it('un método de entrega o pago desconocido no rompe el mensaje', () => {
    const raro = { ...datos, entrega: 'dron', pago: 'cripto' } as unknown as DatosPedido;
    const m = construir(raro);
    assert.match(m, /Forma de entrega: \*dron\*/);
    assert.match(m, /Forma de pago: \*cripto\*/);
  });
});
