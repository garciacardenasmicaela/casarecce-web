import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { DatosPedido, PedidoRegistrado, ResumenPedido } from '../../src/app/core/models';
import { LOTE_PEDIDOS, PedidosApi } from '../../src/app/core/pedido/pedidos.api';
import { CustomerService } from '../../src/app/core/services/customer.service';
import { PRODUCTOS_MOCK } from '../../src/app/core/data/mock-data';
import { crearEntorno, environment } from '../ayuda';

const datos: DatosPedido = {
  nombre: 'Ana', whatsapp: '3815551234', email: '', cuando: 'Para hoy', entrega: 'retiro', pago: 'efectivo', efectivoCon: '', notas: '',
};
const resumen: ResumenPedido = {
  numero: 'ABC234', fecha: new Date(), items: [{ producto: PRODUCTOS_MOCK[0], cantidad: 2 }],
  subtotal: 18400, descuento: 0, total: 18400, descuentoAplicado: false, codigoDescuento: null, localCerrado: false,
};
const pedido = (n: number, estado: PedidoRegistrado['estado'] = 'nuevo'): PedidoRegistrado => ({
  id: `id-${n}`, numero: `N${n}`, nombre: 'A', whatsapp: '1', email: null, items: [], subtotal: 1, descuento: 0, total: 1,
  codigo_descuento: null, cuando: null, entrega: 'retiro', pago: 'efectivo', notas: null, estado, created_at: new Date().toISOString(),
});

describe('PedidosApi.registrar', () => {
  it('modo demo: guarda el pedido en memoria con campos vacíos como null', async () => {
    environment.modoDemo = true;
    const e = crearEntorno();
    const api = e.obtener(PedidosApi);
    await api.registrar(datos, resumen);
    const p = api.pedidos()[0];
    assert.equal(p.email, null);
    assert.equal(p.notas, null);
    assert.equal(p.estado, 'nuevo');
    assert.deepEqual(p.items, [{ nombre: PRODUCTOS_MOCK[0].nombre, cantidad: 2, precio: 9200 }]);
    assert.equal(e.obtener(CustomerService).clientes().some(c => c.whatsapp === '3815551234'), true);
  });

  it('Supabase: llama a registrar_pedido y no toca la libreta si salió bien', async () => {
    environment.modoDemo = false;
    const e = crearEntorno();
    e.supabase.rpcRespuestas['registrar_pedido'] = { data: { ok: true } };
    await e.obtener(PedidosApi).registrar(datos, resumen);
    assert.equal(e.supabase.rpcs[0].nombre, 'registrar_pedido');
    assert.equal(e.supabase.consultas.length, 0);
  });

  it('Supabase: si la función falla, al menos intenta guardar al cliente (y no lanza)', async () => {
    environment.modoDemo = false;
    const e = crearEntorno();
    e.supabase.rpcRespuestas['registrar_pedido'] = { error: { message: 'no existe la función' } };
    await e.obtener(PedidosApi).registrar(datos, resumen);
    assert.equal(e.supabase.consultas[0]?.tabla, 'clientes');
  });
});

describe('PedidosApi (panel admin)', () => {
  beforeEach(() => { environment.modoDemo = false; });

  it('cargar trae la primera página y calcula si hay más', async () => {
    const e = crearEntorno();
    e.supabase.tablas['pedidos'] = { data: Array.from({ length: LOTE_PEDIDOS }, (_, i) => pedido(i)) };
    const api = e.obtener(PedidosApi);
    await api.cargar();
    assert.equal(api.pedidos().length, LOTE_PEDIDOS);
    assert.equal(api.hayMas(), true);
    assert.deepEqual(e.supabase.consultas[0].operaciones.find(o => o.op === 'range')?.args, [0, LOTE_PEDIDOS - 1]);
  });

  it('una página incompleta significa que no hay más', async () => {
    const e = crearEntorno();
    e.supabase.tablas['pedidos'] = { data: [pedido(1), pedido(2)] };
    const api = e.obtener(PedidosApi);
    await api.cargar();
    assert.equal(api.hayMas(), false);
  });

  it('cargarMas agrega la página siguiente sin duplicar pedidos', async () => {
    const e = crearEntorno();
    const primera = Array.from({ length: LOTE_PEDIDOS }, (_, i) => pedido(i));
    e.supabase.tablas['pedidos'] = { data: primera };
    const api = e.obtener(PedidosApi);
    await api.cargar();
    // entró un pedido nuevo: la segunda página arranca repitiendo el último de la primera
    e.supabase.tablas['pedidos'] = { data: [pedido(LOTE_PEDIDOS - 1), pedido(900), pedido(901)] };
    await api.cargarMas();
    assert.equal(api.pedidos().length, LOTE_PEDIDOS + 2);
    assert.equal(api.hayMas(), false);
    assert.deepEqual(e.supabase.consultas[1].operaciones.find(o => o.op === 'range')?.args, [LOTE_PEDIDOS, LOTE_PEDIDOS * 2 - 1]);
    await api.cargarMas();                           // sin más páginas: no consulta
    assert.equal(e.supabase.consultas.length, 2);
  });

  it('cargar con error marca error y deja la lista como estaba', async () => {
    const e = crearEntorno();
    e.supabase.tablas['pedidos'] = { error: { message: 'x' } };
    const api = e.obtener(PedidosApi);
    await api.cargar();
    assert.equal(api.error(), true);
    assert.equal(api.cargando(), false);
  });

  it('cambiarEstado actualiza por id aunque la lista se haya recargado', async () => {
    const e = crearEntorno();
    e.supabase.tablas['pedidos'] = { data: [pedido(1), pedido(2)] };
    const api = e.obtener(PedidosApi);
    await api.cargar();
    const viejo = api.pedidos()[1];
    await api.cargar();                              // nuevas instancias: la comparación por referencia fallaría
    e.supabase.tablas['pedidos'] = { data: [{ id: 'id-2' }] };
    assert.equal(await api.cambiarEstado(viejo, 'entregado'), true);
    assert.equal(api.pedidos().find(p => p.id === 'id-2')?.estado, 'entregado');
    assert.equal(api.pedidos().find(p => p.id === 'id-1')?.estado, 'nuevo');
  });

  it('cambiarEstado devuelve false si RLS no tocó ninguna fila (sesión vencida)', async () => {
    const e = crearEntorno();
    e.supabase.tablas['pedidos'] = { data: [] };
    const api = e.obtener(PedidosApi);
    api.pedidos.set([pedido(1)]);
    assert.equal(await api.cambiarEstado(api.pedidos()[0], 'cancelado'), false);
    assert.equal(api.pedidos()[0].estado, 'nuevo');
  });

  it('cambiarEstado devuelve false ante error y para pedidos sin id', async () => {
    const e = crearEntorno();
    e.supabase.tablas['pedidos'] = { error: { message: 'x' } };
    const api = e.obtener(PedidosApi);
    api.pedidos.set([pedido(1)]);
    assert.equal(await api.cambiarEstado(api.pedidos()[0], 'cancelado'), false);
    assert.equal(await api.cambiarEstado({ ...pedido(2), id: undefined }, 'cancelado'), false);
  });
});
