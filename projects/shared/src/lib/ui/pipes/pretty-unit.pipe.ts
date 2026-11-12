import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'prettyUnit',
  standalone: true
})
export class PrettyUnitPipe implements PipeTransform {
  transform(quantity: number | string | undefined | null, unit: string | undefined | null): string {
    const qty = typeof quantity === 'string' ? parseFloat(quantity.replace(',', '.')) : (quantity ?? 0);
    const u = (unit ?? '').trim().toLowerCase().replace('.', '');

    if (isNaN(qty) || qty <= 0) return `${quantity ?? ''} ${unit ?? ''}`.trim();

    if (u === 'g' && qty >= 1000) {
      const kg = qty / 1000;
      return `${parseFloat(kg.toFixed(2))} kg`;
    }

    if (u === 'kg' && qty < 1) {
      const g = Math.round(qty * 1000);
      return `${g} g`;
    }

    if (u === 'ml' && qty >= 1000) {
      const l = qty / 1000;
      return `${parseFloat(l.toFixed(2))} l`;
    }

    if (u === 'l' && qty < 1) {
      const ml = Math.round(qty * 1000);
      return `${ml} ml`;
    }

    return `${parseFloat(qty.toFixed(2))} ${unit ?? ''}`;
  }
}
