import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * Deja un teléfono argentino en formato internacional para wa.me (54 9 + área + número, sin el 15).
 * Acepta "381 555-1234", "0381 15 555-1234", "+54 9 381 555 1234", "54 381 5551234"…
 */
export function normalizarTelefonoAR(telefono: string): string {
  let n = telefono.replace(/\D/g, '').replace(/^0+/, '');
  if (n.startsWith('54')) {
    n = n.slice(2);
    if (n.startsWith('9')) n = n.slice(1);
  }
  // Formato viejo de celulares: área + 15 + número (el 15 sobra al llamar con 549)
  if (n.length > 10) {
    for (const area of [2, 3, 4]) {
      if (n.slice(area, area + 2) === '15' && n.length - 2 === 10) {
        n = n.slice(0, area) + n.slice(area + 2);
        break;
      }
    }
  }
  return '549' + n;
}

/** Único punto que sabe cómo abrir un chat de WhatsApp con el local. */
@Injectable({ providedIn: 'root' })
export class WhatsAppService {
  private readonly numeroLocal = environment.whatsappLocal;

  enlace(mensaje: string): string {
    return `https://wa.me/${this.numeroLocal}?text=${encodeURIComponent(mensaje)}`;
  }

  /** Enlace para escribirle a un cliente (Argentina: agrega 549 si falta el código de país). */
  enlaceACliente(telefono: string, mensaje: string): string {
    return `https://wa.me/${normalizarTelefonoAR(telefono)}?text=${encodeURIComponent(mensaje)}`;
  }

  /** Abre el chat con el mensaje listo para enviar. Devuelve false si el navegador lo bloqueó. */
  abrirChat(mensaje: string): boolean {
    // Sin 'noopener' en las features: con él window.open devuelve siempre null y no se puede saber si se abrió
    const ventana = window.open(this.enlace(mensaje), '_blank');
    if (ventana) {
      ventana.opener = null;
      return true;
    }
    // Popup bloqueado (común en celulares): se navega en la misma pestaña
    window.location.href = this.enlace(mensaje);
    return true;
  }
}
