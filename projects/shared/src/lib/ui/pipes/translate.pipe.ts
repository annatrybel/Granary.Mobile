import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslationKey, TranslationParams } from '../../core/i18n/translation.types';
import { TranslationService } from '../../core/services/translation.service';

@Pipe({
  name: 't',
  standalone: true,
  pure: false,
})
export class TranslatePipe implements PipeTransform {
  private readonly translationService = inject(TranslationService);

  transform(key: TranslationKey, params?: TranslationParams): string {
    return this.translationService.translate(key, params);
  }
}
