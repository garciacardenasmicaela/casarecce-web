import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { CodigosApi } from '../../src/app/core/descuento/codigos.api';
import { DescuentoService } from '../../src/app/core/descuento/descuento.service';
import { Cliente } from '../../src/app/core/models';
import { CustomerService } from '../../src/app/core/services/customer.service';
import { crearEntorno, environment } from '../ayuda';

const enDias = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const clienteConCodigo = (codigo: string, extra: Partial<Cliente['codigo'] & object> = {}): Cliente => ({
  nombre: 'Ana', whatsapp: '3815551234', email: 'ana@correo.com', dni: '30123456',
  codigo: { codigo, creado_at: enDias(-1), expira_at: enDias(6), usado_at: null, ...extra },
});

describe('CodigosApi (modo demo)', () => {
  beforeEach(() => { environment.modoDemo = true; });
  const montar = (clientes: Cliente[] = []) => {
    const e = crearEntorno();
    e.obtener(CustomerService).clientes.set(clientes);
    return { e, api: e.obtener(CodigosApi), clientes: e.obtener(CustomerService).clientes };
  };
  const datos = { nombre: 'Ana', dni: '30.123.456', email: 'Ana@Correo.com' };

  it('valida email y DNI antes de crear nada', async () => {
    const { api, clientes } = montar();
    assert.equal(await api.solicitar({ ...datos, email: 'mal' }), 'email_invalido');
    assert.equal(await api.solicitar({ ...datos, dni: '123' }), 'dni_invalido');
    assert.equal(clientes().length, 0);
  });

  it('cliente nuevo → crea ficha y código de 8 caracteres', async () => {
    const { api, clientes } = montar();
    assert.equal(await api.solicitar(datos), 'nuevo');
    assert.equal(clientes()[0].dni, '30123456');
    assert.match(clientes()[0].codigo!.codigo, /^[A-Z2-9]{8}$/);
  });

  it('pedirlo de nuevo enseguida → "espera" (no genera otro código)', async () => {
    const { api, clientes } = montar();
    await api.solicitar(datos);
    const codigo = clientes()[0].codigo!.codigo;
    assert.equal(await api.solicitar(datos), 'espera');
    assert.equal(clientes()[0].codigo!.codigo, codigo);
  });

  it('un DNI ya registrado con otro email → dni_registrado', async () => {
    const { api } = montar([clienteConCodigo('ABCDEFGH')]);
    assert.equal(await api.solicitar({ ...datos, email: 'otro@correo.com' }), 'dni_registrado');
  });

  it('un email que ya tiene otro DNI → email_en_uso', async () => {
    const { api } = montar([clienteConCodigo('ABCDEFGH')]);
    assert.equal(await api.solicitar({ ...datos, dni: '11222333' }), 'email_en_uso');
  });

  it('código ya canjeado → "usado" y no se regala otro', async () => {
    const { api } = montar([clienteConCodigo('ABCDEFGH', { usado_at: enDias(-1) })]);
    assert.equal(await api.solicitar(datos), 'usado');
  });

  it('código vencido → "renovado" con código nuevo', async () => {
    const { api, clientes } = montar([clienteConCodigo('ABCDEFGH', { expira_at: enDias(-1) })]);
    assert.equal(await api.solicitar(datos), 'renovado');
    assert.notEqual(clientes()[0].codigo!.codigo, 'ABCDEFGH');
    assert.equal(clientes()[0].codigo!.usado_at, null);
  });

  it('un cliente sin DNI (pidió un pedido antes) recibe el código en su misma ficha', async () => {
    const previo: Cliente = { nombre: 'Ana', whatsapp: '3815551234', email: 'ana@correo.com' };
    const { api, clientes } = montar([previo]);
    assert.equal(await api.solicitar(datos), 'nuevo');
    assert.equal(clientes().length, 1);
    assert.equal(clientes()[0].dni, '30123456');
  });

  it('validar distingue inexistente, usado, vencido y vigente (con o sin guion)', async () => {
    const { api } = montar([
      clienteConCodigo('VIGENTE2'),
      { ...clienteConCodigo('USADOUSA', { usado_at: enDias(-1) }), dni: '1', email: 'b@b.com' },
      { ...clienteConCodigo('VENCIDO3', { expira_at: enDias(-1) }), dni: '2', email: 'c@c.com' },
    ]);
    assert.deepEqual(await api.validar('VIGE-NTE2'), { valido: true });
    assert.deepEqual(await api.validar('vigente2'), { valido: true });
    assert.deepEqual(await api.validar('USADOUSA'), { valido: false, motivo: 'usado' });
    assert.deepEqual(await api.validar('VENCIDO3'), { valido: false, motivo: 'vencido' });
    assert.deepEqual(await api.validar('NOEXISTE'), { valido: false, motivo: 'inexistente' });
  });

  it('canjear solo funciona una vez', async () => {
    const { api } = montar([clienteConCodigo('VIGENTE2')]);
    assert.equal(await api.canjear('VIGENTE2'), 'ok');
    assert.equal(await api.canjear('VIGENTE2'), 'invalido');
    assert.equal(await api.canjear('NOEXISTE'), 'invalido');
  });
});

describe('CodigosApi (Supabase)', () => {
  beforeEach(() => { environment.modoDemo = false; });

  it('solicitar mapea el estado que devuelve la base y "error" si falla', async () => {
    const e = crearEntorno();
    const api = e.obtener(CodigosApi);
    e.supabase.rpcRespuestas['solicitar_codigo'] = { data: { estado: 'renovado' } };
    assert.equal(await api.solicitar({ nombre: 'A', dni: '1', email: 'a@a.com' }), 'renovado');
    assert.deepEqual(e.supabase.rpcs[0].args, { p_nombre: 'A', p_dni: '1', p_email: 'a@a.com' });
    e.supabase.rpcRespuestas['solicitar_codigo'] = { error: { message: 'x' } };
    assert.equal(await api.solicitar({ nombre: 'A', dni: '1', email: 'a@a.com' }), 'error');
  });

  it('canjear: true → ok · false → invalido · error de red → error · excepción → error', async () => {
    const e = crearEntorno();
    const api = e.obtener(CodigosApi);
    e.supabase.rpcRespuestas['canjear_codigo'] = { data: true };
    assert.equal(await api.canjear('ABCDEFGH'), 'ok');
    e.supabase.rpcRespuestas['canjear_codigo'] = { data: false };
    assert.equal(await api.canjear('ABCDEFGH'), 'invalido');
    e.supabase.rpcRespuestas['canjear_codigo'] = { data: null, error: { message: 'timeout' } };
    assert.equal(await api.canjear('ABCDEFGH'), 'error');
    e.supabase.client.rpc = async () => { throw new TypeError('Failed to fetch'); };
    assert.equal(await api.canjear('ABCDEFGH'), 'error');
  });

  it('validar devuelve motivo "error" si la llamada falla', async () => {
    const e = crearEntorno();
    e.supabase.rpcRespuestas['validar_codigo'] = { error: { message: 'x' } };
    assert.deepEqual(await e.obtener(CodigosApi).validar('ABCDEFGH'), { valido: false, motivo: 'error' });
  });
});

describe('DescuentoService', () => {
  beforeEach(() => { environment.modoDemo = true; });
  const montar = (clientes: Cliente[] = []) => {
    const e = crearEntorno();
    e.obtener(CustomerService).clientes.set(clientes);
    return { e, d: e.obtener(DescuentoService) };
  };

  it('aplicar rechaza códigos que no tienen 8 caracteres', async () => {
    const { d } = montar();
    const r = await d.aplicar('ABC');
    assert.equal(r.ok, false);
    assert.equal(d.activo(), false);
  });

  it('aplicar con un código vigente deja el descuento activo (normalizado)', async () => {
    const { d } = montar([clienteConCodigo('VIGENTE2')]);
    const r = await d.aplicar('vige-nte2');
    assert.equal(r.ok, true);
    assert.equal(d.codigoAplicado(), 'VIGENTE2');
    assert.equal(d.activo(), true);
  });

  it('aplicar explica por qué no sirve el código', async () => {
    const { d } = montar([clienteConCodigo('USADOUSA', { usado_at: enDias(-1) }), { ...clienteConCodigo('VENCIDO3', { expira_at: enDias(-1) }), dni: '2', email: 'c@c.com' }]);
    assert.match((await d.aplicar('USADOUSA')).mensaje, /ya fue utilizado/);
    assert.match((await d.aplicar('VENCIDO3')).mensaje, /venció/);
    assert.match((await d.aplicar('NOEXISTE')).mensaje, /no existe/);
    assert.equal(d.activo(), false);
  });

  it('canjear sin código aplicado es "ok" (no hay nada que consumir)', async () => {
    assert.equal(await montar().d.canjear(), 'ok');
  });

  it('canjear consume el código; un segundo canje lo quita y avisa', async () => {
    const { d, e } = montar([clienteConCodigo('VIGENTE2')]);
    await d.aplicar('VIGENTE2');
    assert.equal(await d.canjear(), 'ok');
    assert.equal(d.activo(), true);                 // lo sigue mostrando hasta que se confirme el pedido
    assert.equal(await d.canjear(), 'invalido');
    assert.equal(d.activo(), false);
    assert.match(e.avisos.mensajes[0], /ya no es válido/);
  });

  it('un error de conexión al canjear CONSERVA el código (no se consumió)', async () => {
    const { d, e } = montar([clienteConCodigo('VIGENTE2')]);
    await d.aplicar('VIGENTE2');
    environment.modoDemo = false;
    e.supabase.rpcRespuestas['canjear_codigo'] = { error: { message: 'sin red' } };
    assert.equal(await d.canjear(), 'error');
    assert.equal(d.codigoAplicado(), 'VIGENTE2');
    assert.equal(e.avisos.mensajes.length, 0);
  });
});
