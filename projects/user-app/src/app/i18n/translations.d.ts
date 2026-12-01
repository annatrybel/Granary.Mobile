import type userPl from './pl.json';

declare module '@granary/shared' {
  interface TranslationKeyRegistry {
    userApp: keyof typeof userPl;
  }
}
