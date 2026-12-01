import { SupportedLang } from '../core/i18n/translation.types';

export interface LanguageDto {
  id: SupportedLang;
  code: SupportedLang;
  name: string;
  flagEmoji: string;
  isDefault: boolean;
}
