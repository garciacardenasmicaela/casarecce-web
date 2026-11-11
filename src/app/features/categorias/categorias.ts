import { Component, inject } from '@angular/core';
import { CatalogService } from '../../core/services/catalog.service';
import { CategoryPill } from '../../shared/components/category-pill/category-pill';

/** Barra de filtros de la carta: queda pegada bajo el header mientras se recorren los productos. */
@Component({
  selector: 'app-categorias',
  imports: [CategoryPill],
  templateUrl: './categorias.html',
  styleUrl: './categorias.scss',
  host: { id: 'categorias', role: 'group', 'aria-label': 'Categorías de la carta' },
})
export class Categorias {
  protected readonly catalogo = inject(CatalogService);
}
