import {
  Component,
  signal,
  computed,
  inject,
  OnInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  effect,
  untracked
} from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { 
  ProfileService, 
  APP_ICONS, 
  AuthService, 
  UserProfileDto, 
  HouseholdMember, 
  DietDto, 
  TranslationService, 
  TranslatePipe, 
  MediaUrlPipe,
  ConfirmModalComponent,
  ThemeService,
  compressAndConvertToJpeg,
  readFileAsDataUrl,
  extractApiError
} from '@granary/shared';
import { HouseholdInviteSheetComponent } from './components/household-invite-sheet/household-invite-sheet.component';
import { HelpFaqSheetComponent } from './components/help-faq-sheet/help-faq-sheet.component';
import { PwaInstallService } from '../core/services/pwa-install.service';
import { PushNotificationService } from '../core/services/push-notification.service';
import { ProfilePreferencesService } from './services/profile-preferences.service';
import { RecipeService } from '../recipes/services/recipe.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    HouseholdInviteSheetComponent,
    HelpFaqSheetComponent,
    TranslatePipe,
    MediaUrlPipe,
    ConfirmModalComponent,
    APP_ICONS,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.component.html'
})
export class ProfileComponent implements OnInit {
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly profileService = inject(ProfileService);
  private readonly profilePreferencesService = inject(ProfilePreferencesService);
  private readonly recipeService = inject(RecipeService);
  private readonly authService = inject(AuthService);
  protected readonly themeService = inject(ThemeService);
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly translationService = inject(TranslationService);
  protected readonly pwaInstall = inject(PwaInstallService);
  protected readonly pushService = inject(PushNotificationService);

  isInstallHelpOpen = signal<boolean>(false);
  isLanguageDropdownOpen = signal<boolean>(false);
  isDietaryPreferenceDropdownOpen = signal<boolean>(false);
  isLoading = signal<boolean>(true);

  name = signal<string>('');
  email = signal<string>('');
  hasPassword = signal<boolean>(false);
  avatarUrl = signal<string | null>(null);

  isEditingName = signal<boolean>(false);
  editNameValue = signal<string>('');

  isEmailModalOpen = signal<boolean>(false);
  newEmailValue = signal<string>('');
  currentPasswordValue = signal<string>('');
  isSubmittingEmailChange = signal<boolean>(false);
  emailChangeSuccess = signal<boolean>(false);
  emailChangeError = signal<string | null>(null);

  householdMembers = signal<HouseholdMember[]>([]);
  isHouseholdSheetOpen = signal<boolean>(false);
  isHelpSheetOpen = signal<boolean>(false);

  isLogoutModalOpen = signal<boolean>(false);

  expiryNotifications = signal<boolean>(true);
  isUpdatingPush = signal<boolean>(false);

  readonly isPushSwitchActive = computed(() =>
    this.pushService.isSupported
      ? this.expiryNotifications() && this.pushService.isDeviceSubscribed()
      : this.expiryNotifications()
  );

  readonly diets = signal<DietDto[]>([]);
  readonly selectedDietId = signal<string | null>(null);

  readonly selectedDietLabel = computed(() => {
    const currentId = this.selectedDietId();
    if (!currentId) return 'Standard';
    const found = this.diets().find(d => d.id === currentId);
    return found ? found.name : 'Standard';
  });

  readonly fallbackAvatar = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100' fill='%23FAF9F5' viewBox='0 0 24 24'><rect width='24' height='24' fill='%23FAF9F5'/><circle cx='12' cy='8' r='4' fill='%23D4D4D4'/><path d='M4 20c0-4 4-6 8-6s8 2 8 6' fill='%23D4D4D4'/></svg>";

  constructor() {
    effect(() => {
      const currentLang = this.translationService.currentLang();
      this.translationService.dictionary();
      
      untracked(() => {
        this.loadDiets(currentLang);
      });
      this.cdr.markForCheck();
    });
  }

  ngOnInit(): void {
    const cachedUser = this.authService.currentUser();
    if (cachedUser) {
      const initialName = cachedUser.name || cachedUser.userName || (cachedUser.email ? cachedUser.email.split('@')[0] : '');
      this.name.set(initialName);
      this.email.set(cachedUser.email || '');
      if (cachedUser.hasPassword !== undefined) {
        this.hasPassword.set(!!cachedUser.hasPassword);
      }
      this.avatarUrl.set(cachedUser.avatarUrl || null);
      if (cachedUser.dietId !== undefined) {
        this.selectedDietId.set(cachedUser.dietId);
      }
      if (cachedUser.expiryNotifications !== undefined) {
        this.expiryNotifications.set(cachedUser.expiryNotifications);
      }
      this.isLoading.set(false);
    }

    this.loadDiets(this.translationService.currentLang() || 'pl');
    this.loadUserProfile();
  }

  loadDiets(lang = 'pl'): void {
    this.recipeService.getDiets(lang).subscribe({
      next: (diets) => {
        this.diets.set(diets || []);
        this.cdr.markForCheck();
      },
      error: () => this.diets.set([])
    });
  }

  loadUserProfile(): void {
    this.profilePreferencesService.getProfile().subscribe({
      next: (data: UserProfileDto) => {
        if (data) {
          const resolvedName = data.name || data.userName || (data.email ? data.email.split('@')[0] : 'Użytkownik');
          this.name.set(resolvedName);
          this.email.set(data.email || '');
          this.hasPassword.set(!!data.hasPassword);

          if (data.avatarUrl) this.avatarUrl.set(data.avatarUrl);

          const userDietId = data.dietId ?? null;
          if (userDietId !== undefined) {
            this.selectedDietId.set(userDietId);
          }

          if (data.expiryNotifications !== undefined) this.expiryNotifications.set(data.expiryNotifications);
          if (this.expiryNotifications()) void this.pushService.syncIfGranted();

          this.authService.saveCurrentUser(data);
        }
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        if (!this.name()) this.name.set('Użytkownik');
        this.isLoading.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  startEditName(): void {
    this.editNameValue.set(this.name());
    this.isEditingName.set(true);
  }

  cancelEditName(): void {
    this.isEditingName.set(false);
  }

  openEmailModal(): void {
    if (!this.hasPassword()) return;
    this.newEmailValue.set('');
    this.currentPasswordValue.set('');
    this.emailChangeError.set(null);
    this.emailChangeSuccess.set(false);
    this.isEmailModalOpen.set(true);
  }

  closeEmailModal(): void {
    this.isEmailModalOpen.set(false);
    this.currentPasswordValue.set('');
    this.emailChangeError.set(null);
  }

  submitEmailChange(): void {
    const newEmail = this.newEmailValue().trim();
    const currentPassword = this.currentPasswordValue();
    if (!newEmail || !currentPassword || this.isSubmittingEmailChange()) return;

    this.isSubmittingEmailChange.set(true);
    this.emailChangeError.set(null);

    this.profileService.requestEmailChange(newEmail, currentPassword).subscribe({
      next: () => {
        this.isSubmittingEmailChange.set(false);
        this.emailChangeSuccess.set(true);
        this.currentPasswordValue.set('');
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isSubmittingEmailChange.set(false);
        this.emailChangeError.set(extractApiError(err, 'Nie udało się wysłać linku potwierdzającego zmianę e-maila.'));
        this.cdr.markForCheck();
      }
    });
  }

  saveName(): void {
    const newName = this.editNameValue().trim();
    if (!newName || newName === this.name()) {
      this.isEditingName.set(false);
      return;
    }

    const formData = new FormData();
    formData.append('username', newName);

    this.profileService.updateProfile(formData).subscribe({
      next: () => {
        this.name.set(newName);
        const user = this.authService.currentUser();
        if (user) {
          user.name = newName;
          user.userName = newName;
          this.authService.saveCurrentUser(user);
        }
        this.isEditingName.set(false);
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('Błąd zapisu nazwy:', err);
        this.isEditingName.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  async onAvatarFileChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const previousAvatarUrl = this.avatarUrl();
    try {
      const compressedFile = await compressAndConvertToJpeg(file);
      this.avatarUrl.set(await readFileAsDataUrl(compressedFile));
      this.cdr.markForCheck();

      const formData = new FormData();
      formData.append('avatar', compressedFile);

      this.profileService.updateProfile(formData).subscribe({
        next: (res) => {
          if (!res?.avatarUrl) {
            this.avatarUrl.set(previousAvatarUrl);
            console.error('API nie zwróciło adresu zapisanego awatara.');
            this.cdr.markForCheck();
            return;
          }

          this.avatarUrl.set(res.avatarUrl);
          const user = this.authService.currentUser();
          if (user) {
            user.avatarUrl = res.avatarUrl;
            this.authService.saveCurrentUser(user);
          }
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.avatarUrl.set(previousAvatarUrl);
          console.error('Błąd aktualizacji awatara:', err);
          this.cdr.markForCheck();
        }
      });
    } catch (error) {
      this.avatarUrl.set(previousAvatarUrl);
      console.error('Błąd przygotowania zdjęcia profilowego:', error);
      alert('Nie udało się przetworzyć wybranego zdjęcia.');
      this.cdr.markForCheck();
    } finally {
      input.value = '';
    }
  }

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    img.onerror = null;
    img.src = this.fallbackAvatar;
  }

  goBack(): void {
    this.location.back();
  }

  openHouseholdSheet(): void {
    this.isHouseholdSheetOpen.set(true);
  }

  closeHouseholdSheet(): void {
    this.isHouseholdSheetOpen.set(false);
  }

  toggleDarkMode(): void {
    const nextMode = this.themeService.isDark() ? 'light' : 'dark';
    this.themeService.setTheme(nextMode, true);
  }

  async toggleExpiryNotifications(): Promise<void> {
    if (this.isUpdatingPush()) return;

    const currentlyActive = this.isPushSwitchActive();
    const nextValue = !currentlyActive;
    const previousPreference = this.expiryNotifications();

    this.isUpdatingPush.set(true);
    try {
      if (nextValue && this.pushService.isSupported) {
        const subscribed = await this.pushService.subscribe();
        if (!subscribed) {
          this.cdr.markForCheck();
          return;
        }
      }

      if (this.expiryNotifications() !== nextValue) {
        this.expiryNotifications.set(nextValue);
        await firstValueFrom(this.profileService.updateExpiryNotifications(nextValue));
        const user = this.authService.currentUser();
        if (user) {
          this.authService.saveCurrentUser({ ...user, expiryNotifications: nextValue });
        }
      }
    } catch (err) {
      this.expiryNotifications.set(previousPreference);
      console.error('Błąd zapisu preferencji powiadomień:', err);
    } finally {
      this.isUpdatingPush.set(false);
      this.cdr.markForCheck();
    }
  }

  updateDietaryPreference(dietId: string | null): void {
    this.profileService.updateDietaryPreference(dietId).subscribe({
      next: () => {
        this.selectedDietId.set(dietId);
        const user = this.authService.currentUser();
        if (user) {
          user.dietId = dietId;
          this.authService.saveCurrentUser(user);
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('Błąd zapisu preferencji dietetycznej:', err);
      }
    });
  }

  toggleDietaryPreferenceDropdown(event: Event): void {
    event.stopPropagation();
    this.isDietaryPreferenceDropdownOpen.update(v => !v);
  }

  selectDietaryPreference(dietId: string | null): void {
    this.updateDietaryPreference(dietId);
    this.isDietaryPreferenceDropdownOpen.set(false);
  }

  async installApp(): Promise<void> {
    if (this.pwaInstall.canPrompt()) {
      const outcome = await this.pwaInstall.promptInstall();
      if (outcome !== 'unavailable') {
        this.isInstallHelpOpen.set(false);
        this.cdr.markForCheck();
        return;
      }
    }
    this.isInstallHelpOpen.update(v => !v);
  }

  openLogoutModal(): void {
    this.isLogoutModalOpen.set(true);
  }

  closeLogoutModal(): void {
    this.isLogoutModalOpen.set(false);
  }

  performLogout(): void {
    this.isLogoutModalOpen.set(false);
    this.authService.logout();
    this.router.navigate(['/auth']);
  }

  toggleLanguageDropdown(event: Event): void {
    event.stopPropagation();
    this.isLanguageDropdownOpen.update(v => !v);
  }

  selectLanguage(code: string): void {
    this.translationService.setLanguage(code, true);
    this.isLanguageDropdownOpen.set(false);
  }
}
