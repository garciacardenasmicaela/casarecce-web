import { Injectable, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { DatosPedido, EstadoPedido, PedidoRegistrado, ResumenPedido } from '../models';
import { CustomerService } from '../services/customer.service';
import { SupabaseService } from '../services/supabase.service';

/** Cantidad de pedidos que se traen por página en el panel. */
export const LOTE_PEDIDOS = 50;

/**
 * Historial de pedidos. La web guarda cada pedido con la función SQL `registrar_pedido`
 * (que además completa la ficha del cliente); el admin los lee y cambia su estado.
 */
@Injectable({ providedIn: 'root' })
export class PedidosApi {
  private readonly supabase = inject(SupabaseService);
  private readonly clientes = inject(CustomerService);

  readonly pedidos = signal<PedidoRegistrado[]>([]);
  readonly cargando = signal(false);
  readonly error = signal(false);
  /** Hay más pedidos viejos para traer con `cargarMas()`. */
  readonly hayMas = signal(false);

  /** Guarda el pedido enviado. Nunca interrumpe al cliente: si falla, queda igual en su WhatsApp. */
  async registrar(datos: DatosPedido, resumen: ResumenPedido) {
    const cliente = { nombre: datos.nombre, whatsapp: datos.whatsapp, email: datos.email };
    const pedido: PedidoRegistrado = {
      numero: resumen.numero,
      nombre: datos.nombre,
      whatsapp: datos.whatsapp,
      email: datos.email || null,
      items: resumen.items.map(i => ({ nombre: i.producto.nombre, cantidad: i.cantidad, precio: i.producto.precio })),
      subtotal: resumen.subtotal,
      descuento: resumen.descuento,
      total: resumen.total,
      codigo_descuento: resumen.codigoDescuento,
      cuando: datos.cuando || null,
      entrega: datos.entrega,
      pago: datos.pago,
      notas: datos.notas || null,
      estado: 'nuevo',
      created_at: new Date().toISOString(),
    };

    if (environment.modoDemo) {
      this.clientes.registrar(cliente);
      this.pedidos.update(lista => [pedido, ...lista]);
      return;
    }
    this.clientes.datosActuales.set(cliente);
    try {
      const { data, error } = await this.supabase.client.rpc('registrar_pedido', { p: pedido });
      if (error) throw error;
      if (data?.ok) return;
      console.warn('Pedido no guardado en el historial', data);
    } catch (e) {
      // Función todavía no creada (migración 0007 pendiente) o sin red: al menos queda la ficha del cliente
      console.error('No se pudo guardar el pedido', e);
      this.clientes.registrar(cliente);
    }
  }

  // ---------- admin ----------
  /** Trae la primera página (los más nuevos). */
  async cargar() {
    if (environment.modoDemo) return;
    this.cargando.set(true);
    this.error.set(false);
    const pagina = await this.traer(0);
    this.cargando.set(false);
    if (!pagina) return this.error.set(true);
    this.pedidos.set(pagina);
    this.hayMas.set(pagina.length === LOTE_PEDIDOS);
  }

  /** Agrega la página siguiente (pedidos más viejos) a la lista. */
  async cargarMas() {
    if (environment.modoDemo || this.cargando() || !this.hayMas()) return;
    this.cargando.set(true);
    const pagina = await this.traer(this.pedidos().length);
    this.cargando.set(false);
    if (!pagina) return;
    // Se descartan repetidos por si entró un pedido nuevo mientras tanto
    const vistos = new Set(this.pedidos().map(p => p.id));
    this.pedidos.update(lista => [...lista, ...pagina.filter(p => !vistos.has(p.id))]);
    this.hayMas.set(pagina.length === LOTE_PEDIDOS);
  }

  private async traer(desde: number): Promise<PedidoRegistrado[] | null> {
    const { data, error } = await this.supabase.client
      .from('pedidos')
      .select('*')
      .order('created_at', { ascending: false })
      .range(desde, desde + LOTE_PEDIDOS - 1);
    if (error) {
      console.error(error);
      return null;
    }
    return (data ?? []) as PedidoRegistrado[];
  }

  async cambiarEstado(pedido: PedidoRegistrado, estado: EstadoPedido): Promise<boolean> {
    if (!environment.modoDemo) {
      if (!pedido.id) return false;
      const { data, error } = await this.supabase.client.from('pedidos').update({ estado }).eq('id', pedido.id).select('id');
      // Sin permisos (RLS) Supabase no da error: simplemente no actualiza ninguna fila
      if (error || !data?.length) {
        console.error(error ?? 'El pedido no se actualizó (¿sesión vencida?)');
        return false;
      }
    }
    const mismo = (p: PedidoRegistrado) => (pedido.id ? p.id === pedido.id : p === pedido);
    this.pedidos.update(lista => lista.map(p => (mismo(p) ? { ...p, estado } : p)));
    return true;
  }
}
