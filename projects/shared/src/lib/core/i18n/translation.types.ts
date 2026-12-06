import { InjectionToken, Provider } from '@angular/core';

export type SupportedLang = 'pl' | 'en';

export type TranslationDictionary = Record<string, string>;

export type TranslationParams = Record<string, string | number>;

export type LocaleLoader = () => Promise<TranslationDictionary | { default: TranslationDictionary }>;

export type LocaleLoaders = Partial<Record<SupportedLang, LocaleLoader>>;

export type SharedTranslationKey =
  | 'common.add'
  | 'common.addToList'
  | 'common.back'
  | 'common.cancel'
  | 'common.close'
  | 'common.confirm'
  | 'common.days.one'
  | 'common.days.few'
  | 'common.days.many'
  | 'common.delete'
  | 'common.loading'
  | 'common.min'
  | 'common.ok'
  | 'common.optional'
  | 'common.other'
  | 'common.save'
  | 'common.saving'
  | 'common.servings.one'
  | 'common.servings.few'
  | 'common.servings.many'
  | 'confirmModal.cancel'
  | 'confirmModal.confirm'
  | 'confirmModal.defaultConfirm'
  | 'confirmModal.defaultTitle'
  | 'confirmModal.title'
  | 'units.g'
  | 'units.kg'
  | 'units.l'
  | 'units.ml'
  | 'units.pcs'
  | 'units.pkg'
  | 'units.pinch'
  | 'units.cup'
  | 'units.tbsp'
  | 'units.tsp'
  | 'units.short.g'
  | 'units.short.kg'
  | 'units.short.l'
  | 'units.short.ml'
  | 'units.short.pcs'
  | 'units.short.pkg'
  | 'units.short.pinch'
  | 'units.short.cup'
  | 'units.short.tbsp'
  | 'units.short.tsp'
  | 'errors.Ai.EmptyResponse'
  | 'errors.Ai.InvalidResponse'
  | 'errors.Ai.NotConfigured'
  | 'errors.Ai.UpstreamError'
  | 'errors.AiImage.ModerationRejected'
  | 'errors.AiImage.ProviderFailed'
  | 'errors.Auth.AccountLocked'
  | 'errors.Auth.AccountNotConfirmed'
  | 'errors.Auth.CreationFailed'
  | 'errors.Auth.DisallowedOrigin'
  | 'errors.Auth.EmailRequired'
  | 'errors.Auth.ExternalEmailUnverified'
  | 'errors.Auth.ExternalFailed'
  | 'errors.Auth.Forbidden'
  | 'errors.Auth.InvalidCredentials'
  | 'errors.Auth.InvalidRefreshToken'
  | 'errors.Auth.InvalidUsername'
  | 'errors.Auth.LinkFailed'
  | 'errors.Auth.PasswordResetFailed'
  | 'errors.Auth.PrivilegesRequired'
  | 'errors.Auth.RefreshTokenExpired'
  | 'errors.Auth.RefreshTokenRequired'
  | 'errors.Auth.RefreshTokenReused'
  | 'errors.Auth.Unauthorized'
  | 'errors.Auth.UserExists'
  | 'errors.Auth.UsernameTaken'
  | 'errors.Category.AlreadyExists'
  | 'errors.Category.CannotDeleteDefault'
  | 'errors.Category.HasProducts'
  | 'errors.Category.ImageEmpty'
  | 'errors.Category.ImageTooLarge'
  | 'errors.Category.InvalidDisplayOrder'
  | 'errors.Category.InvalidImageType'
  | 'errors.Category.InvalidImageUrl'
  | 'errors.Category.InvalidName'
  | 'errors.Category.InvalidTranslations'
  | 'errors.Category.MissingFallback'
  | 'errors.Category.NotFound'
  | 'errors.Diet.NotFound'
  | 'errors.Email.MissingContent'
  | 'errors.Localization.DefaultLanguageMissing'
  | 'errors.Notification.NotFound'
  | 'errors.Pantry.InvalidStatus'
  | 'errors.Pantry.ProductNameRequired'
  | 'errors.Pantry.ProductRequired'
  | 'errors.PantryItem.NotFound'
  | 'errors.Product.AlreadyOfficial'
  | 'errors.Product.Conflict'
  | 'errors.Product.CustomCannotBeEditedDirectly'
  | 'errors.Product.NameConflict'
  | 'errors.Product.NameRequired'
  | 'errors.Product.NotFound'
  | 'errors.Profile.AvatarEmpty'
  | 'errors.Profile.AvatarTooLarge'
  | 'errors.Profile.EmailChangeFailed'
  | 'errors.Profile.EmailChangeRequiresPassword'
  | 'errors.Profile.InvalidAvatarType'
  | 'errors.Profile.InvalidCurrentPassword'
  | 'errors.Profile.InvalidPassword'
  | 'errors.Profile.LanguageRequired'
  | 'errors.Profile.PasswordAlreadySet'
  | 'errors.Profile.PasswordRequired'
  | 'errors.Profile.SameEmail'
  | 'errors.Profile.UnsupportedLanguage'
  | 'errors.Profile.UsernameUpdateFailed'
  | 'errors.RateLimit.Exceeded'
  | 'errors.Recipe.DuplicateIngredient'
  | 'errors.Recipe.IngredientsRequired'
  | 'errors.Recipe.NotFound'
  | 'errors.Recipe.StepsRequired'
  | 'errors.Recipe.TitleRequired'
  | 'errors.Recipe.VoteOnlyOfficial'
  | 'errors.Request.BadRequest'
  | 'errors.Request.Error'
  | 'errors.Server.DataProcessingError'
  | 'errors.Server.InternalError'
  | 'errors.ShoppingList.Conflict'
  | 'errors.ShoppingList.NoItemsSelected'
  | 'errors.ShoppingList.NotFound'
  | 'errors.ShoppingList.ProductNameRequired'
  | 'errors.ShoppingListItem.NotFound'
  | 'errors.Storage.ExternalUrlNotAllowed'
  | 'errors.Storage.ImageTooLarge'
  | 'errors.Storage.InvalidImageData'
  | 'errors.Storage.UploadFailed'
  | 'errors.User.NotFound'
  | 'errors.UserMgmt.CreateFailed'
  | 'errors.UserMgmt.InvalidRoleId'
  | 'errors.UserMgmt.InvalidUserId'
  | 'errors.UserMgmt.RoleNotFound'
  | 'errors.UserMgmt.SelfAction'
  | 'errors.UserMgmt.UpdateFailed'
  | 'errors.UserMgmt.UserIdRequired'
  | 'errors.Validation.Failed'
  | 'errors.Vision.ImageRequired'
  | 'errors.Vision.ImageTooLarge'
  | 'errors.Vision.InvalidImageType'
  | 'errors.WebPush.InvalidSubscription'
  | 'errors.WebPush.NotConfigured';

/**
 * Applications augment this interface via `declare module '@granary/shared'`
 * to add their own compile-time-checked translation keys.
 */
export interface TranslationKeyRegistry {
  shared: SharedTranslationKey;
}

export type TranslationKey = TranslationKeyRegistry[keyof TranslationKeyRegistry];

export type PluralBaseKey<K extends string = TranslationKey> =
  K extends `${infer Base}.one` ? Base : never;

export const TRANSLATION_LOADERS = new InjectionToken<LocaleLoaders[]>('TRANSLATION_LOADERS');

export function provideTranslations(loaders: LocaleLoaders): Provider {
  return {
    provide: TRANSLATION_LOADERS,
    multi: true,
    useValue: loaders,
  };
}
