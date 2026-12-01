import { Pipe, PipeTransform, inject } from '@angular/core';
import { PluralBaseKey, TranslationParams } from '../../core/i18n/translation.types';
import { TranslationService } from '../../core/services/translation.service';

@Pipe({
  name: 'tPlural',
  standalone: true,
  pure: false,
})
export class PluralPipe implements PipeTransform {
  private readonly translationService = inject(TranslationService);

  transform(key: PluralBaseKey, count: number, params?: TranslationParams): string {
    return this.translationService.plural(key, count, params);
  }
}
