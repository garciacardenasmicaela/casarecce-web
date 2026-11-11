import { Component } from '@angular/core';
import { BrandSeal } from '../../shared/components/brand-seal/brand-seal';
import { Reveal } from '../../shared/directives/reveal.directive';
import { SectionHeader } from '../../shared/components/section-header/section-header';

@Component({
  selector: 'app-local-info',
  imports: [BrandSeal, SectionHeader, Reveal],
  templateUrl: './local-info.html',
  styleUrl: './local-info.scss',
  host: { id: 'nosotros' },
})
export class LocalInfo {
  protected readonly pasos = [
    { titulo: 'Elegís online', texto: 'Con porciones exactas en cada plato para calcular fácil.' },
    { titulo: 'Sin registros', texto: 'Tu pedido sale armado y prolijo directo al WhatsApp del local.' },
    { titulo: 'Retiro o envío', texto: 'Retirás por el local o coordinamos envío por Uber Flash.' },
  ];
}
