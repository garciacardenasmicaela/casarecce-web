import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { DatosDescuento, ResultadoCanje, ResultadoSolicitud, ResultadoValidacion } from '../models';
import { CustomerService } from '../services/customer.service';
import { SupabaseService } from '../services/supabase.service';
import { DIAS_VIGENCIA, estadoDeCodigo, generarCodigoDemo, normalizarCodigo } from './codigo.utils';

/**
 * Operaciones del cliente sobre su código. En producción llama a las funciones SQL
 * (solicitar_codigo, validar_codigo, canjear_codigo); en modo demo simula lo mismo en memoria.
 */
@Injectable({ providedIn: 'root' })
export class CodigosApi {
  private readonly supabase = inject(SupabaseService);
  private readonly clientes = inject(CustomerService);

  async solicitar(datos: DatosDescuento): Promise<ResultadoSolicitud> {
    if (environment.modoDemo) return this.solicitarDemo(datos);
    const { data, error } = await this.supabase.client.rpc('solicitar_codigo', {
      p_nombre: datos.nombre, p_dni: datos.dni, p_email: datos.email,
    });
    if (error) { console.error(error); return 'error'; }
    return (data?.estado ?? 'error') as ResultadoSolicitud;
  }

  async validar(codigo: string): Promise<ResultadoValidacion> {
    if (environment.modoDemo) return this.validarDemo(codigo);
    const { data, error } = await this.supabase.client.rpc('validar_codigo', { p_codigo: codigo });
    if (error) { console.error(error); return { valido: false, motivo: 'error' }; }
    return data as ResultadoValidacion;
  }

  async canjear(codigo: string): Promise<ResultadoCanje> {
    if (environment.modoDemo) return this.canjearDemo(codigo) ? 'ok' : 'invalido';
    try {
      const { data, error } = await this.supabase.client.rpc('canjear_codigo', { p_codigo: codigo });
      if (error) {
        console.error(error);
        return 'error';
      }
      return data === true ? 'ok' : 'invalido';
    } catch (e) {
      console.error(e);
      return 'error';
    }
  }

  // ---------- modo demo ----------
  private buscarDemo(codigo: string) {
    const c = normalizarCodigo(codigo);
    return this.clientes.clientes().find(cl => cl.codigo?.codigo === c);
  }

  private solicitarDemo(d: DatosDescuento): ResultadoSolicitud {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return 'email_invalido';
    const dni = d.dni.replace(/\D/g, '');
    if (!/^\d{7,8}$/.test(dni)) return 'dni_invalido';
    const email = d.email.toLowerCase();
    const porDni = this.clientes.clientes().find(c => c.dni === dni);
    if (porDni && porDni.email.toLowerCase() !== email) return 'dni_registrado';
    const porEmail = this.clientes.clientes().find(c => c.email.toLowerCase() === email);
    if (!porDni && porEmail?.dni) return 'email_en_uso';
    const existente = porDni ?? porEmail;
    if (existente?.codigo?.usado_at) return 'usado';
    if (existente?.codigo && estadoDeCodigo(existente.codigo) === 'vigente') return 'espera';

    const ahora = new Date();
    const codigo = {
      codigo: generarCodigoDemo(),
      creado_at: ahora.toISOString(),
      expira_at: new Date(ahora.getTime() + DIAS_VIGENCIA * 86_400_000).toISOString(),
      usado_at: null,
    };
    this.clientes.clientes.update(lista =>
      existente
        ? lista.map(c => (c === existente ? { ...c, dni, codigo } : c))
        : [{ nombre: d.nombre, whatsapp: '', email: d.email, dni, codigo }, ...lista],
    );
    // Igual que la función SQL: 'renovado' solo si ya tenía un código (vencido); si no, es un código nuevo
    return existente?.codigo ? 'renovado' : 'nuevo';
  }

  private validarDemo(codigo: string): ResultadoValidacion {
    const cliente = this.buscarDemo(codigo);
    if (!cliente?.codigo) return { valido: false, motivo: 'inexistente' };
    const estado = estadoDeCodigo(cliente.codigo);
    return estado === 'vigente' ? { valido: true } : { valido: false, motivo: estado };
  }

  private canjearDemo(codigo: string): boolean {
    const cliente = this.buscarDemo(codigo);
    if (!cliente?.codigo || estadoDeCodigo(cliente.codigo) !== 'vigente') return false;
    this.clientes.clientes.update(lista =>
      lista.map(c => (c === cliente ? { ...c, codigo: { ...c.codigo!, usado_at: new Date().toISOString() } } : c)),
    );
    return true;
  }
}
