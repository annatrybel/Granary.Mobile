import type adminPl from './pl.json';

declare module '@granary/shared' {
  interface TranslationKeyRegistry {
    adminApp: keyof typeof adminPl;
  }
}
