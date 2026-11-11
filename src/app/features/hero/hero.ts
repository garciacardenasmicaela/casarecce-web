import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { DialogsService } from '../../core/services/dialogs.service';
import { BrandMonogram } from '../../shared/components/brand-monogram/brand-monogram';
import { BrandSeal } from '../../shared/components/brand-seal/brand-seal';
import { ImgFallback } from '../../shared/directives/img-fallback.directive';
import { Parallax } from '../../shared/directives/parallax.directive';
import { Reveal } from '../../shared/directives/reveal.directive';

@Component({
  selector: 'app-hero',
  imports: [MatButtonModule, MatIconModule, RouterLink, BrandMonogram, BrandSeal, ImgFallback, Reveal, Parallax],
  templateUrl: './hero.html',
  styleUrl: './hero.scss',
})
export class Hero {
  protected readonly dialogs = inject(DialogsService);
  protected readonly imagen =
    'https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&q=80&w=1000';
  protected readonly hechos = ['Elaboración diaria', 'Sémola seleccionada y huevos de campo', 'Sin conservantes artificiales'];
}
