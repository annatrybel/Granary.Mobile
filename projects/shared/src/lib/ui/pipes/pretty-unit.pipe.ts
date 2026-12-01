import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslationService } from '../../core/services/translation.service';
import { normalizeUnit } from '../../core/utils/unit-conversion.util';

@Pipe({
  name: 'prettyUnit',
  standalone: true,
  pure: false,
})
export class PrettyUnitPipe implements PipeTransform {
  private readonly translationService = inject(TranslationService, { optional: true });

  transform(quantity: number | string | undefined | null, unit: string | undefined | null): string {
    const qty = typeof quantity === 'string' ? parseFloat(quantity.replace(',', '.')) : (quantity ?? 0);
    const canonical = normalizeUnit(unit);

    if (isNaN(qty) || qty <= 0) {
      return `${quantity ?? ''} ${this.formatUnit(canonical, unit)}`.trim();
    }

    if (canonical === 'g' && qty >= 1000) {
      return `${parseFloat((qty / 1000).toFixed(2))} ${this.formatUnit('kg', 'kg')}`;
    }

    if (canonical === 'kg' && qty < 1) {
      return `${Math.round(qty * 1000)} ${this.formatUnit('g', 'g')}`;
    }

    if (canonical === 'ml' && qty >= 1000) {
      return `${parseFloat((qty / 1000).toFixed(2))} ${this.formatUnit('l', 'l')}`;
    }

    if (canonical === 'l' && qty < 1) {
      return `${Math.round(qty * 1000)} ${this.formatUnit('ml', 'ml')}`;
    }

    const displayUnit = this.formatUnit(canonical, unit);
    return `${parseFloat(qty.toFixed(2))}${displayUnit ? ' ' + displayUnit : ''}`;
  }

  private formatUnit(canonical: string, rawUnit: string | undefined | null): string {
    if (!canonical) return (rawUnit ?? '').trim();
    const localized = this.translationService?.tryTranslate(`units.short.${canonical}`);
    return localized ?? (rawUnit ?? canonical).trim();
  }
}
