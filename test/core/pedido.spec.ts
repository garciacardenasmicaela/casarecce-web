import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { DatosPedido } from '../../src/app/core/models';
import { DescuentoService } from '../../src/app/core/descuento/descuento.service';
import { PedidosApi } from '../../src/app/core/pedido/pedidos.api';
import { PedidoService } from '../../src/app/core/pedido/pedido.service';
import { WhatsAppService } from '../../src/app/core/pedido/whatsapp.service';
import { CartService } from '../../src/app/core/services/cart.service';
import { CatalogService } from '../../src/app/core/services/catalog.service';
import { CustomerService } from '../../src/app/core/services/customer.service';
import { StoreStatusService } from '../../src/app/core/services/store-status.service';
import { crearEntorno, environment, esperar, instalarAlmacenamiento } from '../ayuda';

const datos: DatosPedido = {
  nombre: 'Ana', whatsapp: '381 555-1234', email: 'ana@correo.com', cuando: 'Para hoy',
  entrega: 'retiro', pago: 'transferencia', efectivoCon: '', notas: '',
};

function montar() {
  const chats: string[] = [];
  const e = crearEntorno([{ provide: WhatsAppService, useValue: { abrirChat: (m: string) => (chats.push(m), true) } }]);
  const carrito = e.obtener(CartService);
  const catalogo = e.obtener(CatalogService);
  return { e, chats, carrito, catalogo, servicio: e.obtener(PedidoService), descuentos: e.obtener(DescuentoService), api: e.obtener(PedidosApi) };
}

describe('PedidoService.confirmar', () => {
  beforeEach(() => { environment.modoDemo = true; instalarAlmacenamiento(); });

  it('con el carrito vacío avisa y no abre WhatsApp', async () => {
    const { servicio, chats, e } = montar();
    assert.equal(await servicio.confirmar(datos), false);
    assert.equal(chats.length, 0);
    assert.match(e.avisos.mensajes[0], /Agregá al menos un plato/);
  });

  it('pedido normal: abre WhatsApp con el mensaje, registra y vacía el carrito', async () => {
    const { servicio, chats, carrito, catalogo, api, e } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    carrito.agregar(catalogo.buscar('1')!);
    assert.equal(await servicio.confirmar(datos), true);
    assert.equal(chats.length, 1);
    assert.match(chats[0], /NUEVO PEDIDO · CASARECCE/);
    assert.match(chats[0], /2 x Sorrentinos/);
    assert.equal(carrito.vacio(), true);
    await esperar();
    assert.equal(api.pedidos().length, 1);
    assert.equal(api.pedidos()[0].total, 18400);
    assert.match(api.pedidos()[0].numero, /^[2-9A-HJ-NP-Z]{6}$/);
    assert.match(e.avisos.mensajes.at(-1)!, /Pedido #/);
    assert.equal(servicio.enviando(), false);
  });

  it('el número del mensaje coincide con el del pedido guardado', async () => {
    const { servicio, chats, carrito, catalogo, api } = montar();
    carrito.agregar(catalogo.buscar('2')!);
    await servicio.confirmar(datos);
    await esperar();
    assert.ok(chats[0].includes(`Pedido N° *${api.pedidos()[0].numero}*`));
  });

  it('con código de 10% OFF: lo consume, lo refleja en el total y lo quita después', async () => {
    const { servicio, chats, carrito, catalogo, descuentos, e, api } = montar();
    const hoy = Date.now();
    e.obtener(CustomerService).clientes.set([{
      nombre: 'Ana', whatsapp: '1', email: 'a@a.com', dni: '1',
      codigo: { codigo: 'VIGENTE2', creado_at: new Date(hoy).toISOString(), expira_at: new Date(hoy + 86_400_000).toISOString(), usado_at: null },
    }]);
    carrito.agregar(catalogo.buscar('1')!);
    await descuentos.aplicar('VIGENTE2');
    assert.equal(await servicio.confirmar(datos), true);
    assert.match(chats[0], /Descuento 10% primera compra \(código VIGE-NTE2\): -\$\s?920/);
    assert.equal(descuentos.activo(), false);
    await esperar();
    assert.equal(api.pedidos()[0].total, 9200 - 920);
    assert.equal(api.pedidos()[0].descuento, 920);
  });

  it('si el código ya no sirve, NO envía el pedido y quita el descuento', async () => {
    const { servicio, chats, carrito, catalogo, descuentos } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    descuentos.codigoAplicado.set('NOEXISTE');
    assert.equal(await servicio.confirmar(datos), false);
    assert.equal(chats.length, 0);
    assert.equal(carrito.cantidad(), 1);             // el cliente conserva su pedido
    assert.equal(descuentos.activo(), false);
  });

  it('si falla la conexión al canjear, conserva carrito y código y permite reintentar', async () => {
    const { servicio, chats, carrito, catalogo, descuentos, e } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    descuentos.codigoAplicado.set('VIGENTE2');
    environment.modoDemo = false;
    e.supabase.rpcRespuestas['canjear_codigo'] = { error: { message: 'sin red' } };
    assert.equal(await servicio.confirmar(datos), false);
    assert.equal(chats.length, 0);
    assert.equal(carrito.cantidad(), 1);
    assert.equal(descuentos.codigoAplicado(), 'VIGENTE2');
    assert.match(e.avisos.mensajes.at(-1)!, /problema de conexión/);
    assert.equal(servicio.enviando(), false);
  });

  it('un doble toque no canjea ni envía dos veces', async () => {
    const { servicio, chats, carrito, catalogo } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    const [a, b] = await Promise.all([servicio.confirmar(datos), servicio.confirmar(datos)]);
    assert.deepEqual([a, b].sort(), [false, true]);
    assert.equal(chats.length, 1);
  });

  it('si registrar el pedido falla, el cliente igual queda con su WhatsApp abierto', async () => {
    const { servicio, chats, carrito, catalogo, api } = montar();
    api.registrar = async () => { throw new Error('boom'); };
    carrito.agregar(catalogo.buscar('1')!);
    assert.equal(await servicio.confirmar(datos), true);
    await esperar();
    assert.equal(chats.length, 1);
  });

  it('marca el pedido como encargo cuando el local está cerrado', async () => {
    const { servicio, chats, carrito, catalogo, e } = montar();
    e.obtener(StoreStatusService).estado.set('cerrado');
    carrito.agregar(catalogo.buscar('1')!);
    await servicio.confirmar(datos);
    assert.match(chats[0], /con el local cerrado/);
  });
});
