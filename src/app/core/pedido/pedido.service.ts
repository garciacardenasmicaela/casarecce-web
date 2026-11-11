import { Injectable, inject, signal } from '@angular/core';
import { DatosPedido, ResumenPedido } from '../models';
import { DescuentoService } from '../descuento/descuento.service';
import { CartService } from '../services/cart.service';
import { CustomerService } from '../services/customer.service';
import { NotificationService } from '../services/notification.service';
import { StoreStatusService } from '../services/store-status.service';
import { generarNumeroPedido } from '../../shared/utils/numero-pedido';
import { PedidosApi } from './pedidos.api';
import { PedidoMensajeBuilder } from './pedido-mensaje.builder';
import { WhatsAppService } from './whatsapp.service';

/**
 * Orquesta la confirmación del pedido:
 * resumen del carrito → mensaje → WhatsApp → registro del cliente → carrito vacío.
 */
@Injectable({ providedIn: 'root' })
export class PedidoService {
  private readonly carrito = inject(CartService);
  private readonly clientes = inject(CustomerService);
  private readonly notificar = inject(NotificationService);
  private readonly descuentos = inject(DescuentoService);
  private readonly mensajes = inject(PedidoMensajeBuilder);
  private readonly whatsapp = inject(WhatsAppService);
  private readonly local = inject(StoreStatusService);
  private readonly pedidos = inject(PedidosApi);

  /** true mientras se confirma un pedido (evita que un doble toque canjee el código dos veces). */
  readonly enviando = signal(false);

  /** Devuelve true si el pedido se envió (y el carrito quedó vacío). El código de 10% OFF se canjea acá. */
  async confirmar(datos: DatosPedido): Promise<boolean> {
    if (this.enviando()) return false;
    if (this.carrito.vacio()) {
      this.notificar.mostrar('Agregá al menos un plato para enviar el pedido');
      return false;
    }

    this.enviando.set(true);
    try {
      // El código se marca como usado antes de enviar. Si ya no sirve se quita el descuento y el cliente revisa el nuevo total;
      // si falló la conexión se conserva el código (no se consumió) y se puede reintentar.
      const canje = await this.descuentos.canjear();
      if (canje === 'invalido') return false;
      if (canje === 'error') {
        this.notificar.mostrar('No pudimos validar tu código por un problema de conexión. Probá de nuevo.');
        return false;
      }

      // Se arma el resumen y se abre WhatsApp antes que cualquier otra cosa: lo registrado nunca bloquea el pedido
      const resumen = this.armarResumen();
      this.whatsapp.abrirChat(this.mensajes.construir(datos, resumen));
      this.carrito.vaciar();
      this.descuentos.quitar();
      this.notificar.mostrar(`Pedido #${resumen.numero} listo: confirmalo en WhatsApp para enviarlo`);
      void this.pedidos.registrar(datos, resumen).catch(e => console.error('No se pudo registrar el pedido', e));
      return true;
    } finally {
      this.enviando.set(false);
    }
  }

  private armarResumen(): ResumenPedido {
    return {
      numero: generarNumeroPedido(),
      fecha: new Date(),
      items: this.carrito.items(),
      subtotal: this.carrito.subtotal(),
      descuento: this.carrito.descuento(),
      total: this.carrito.total(),
      descuentoAplicado: this.descuentos.activo(),
      codigoDescuento: this.descuentos.codigoAplicado(),
      localCerrado: this.local.estado() === 'cerrado',
    };
  }
}
