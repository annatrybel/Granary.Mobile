import {
  Component,
  input,
  output,
  signal,
  inject,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ProfileService,
  ContactMessageDto,
  APP_ICONS,
  SwipeToCloseDirective,
  TranslatePipe,
  TranslationKey,
  TranslationService,
  extractApiError,
} from '@granary/shared';

interface FaqItem {
  id: string;
  questionKey: TranslationKey;
  answerKey: TranslationKey;
}

interface ContactTopic {
  id: string;
  labelKey: TranslationKey;
}

@Component({
  selector: 'app-help-faq-sheet',
  standalone: true,
  imports: [CommonModule, TranslatePipe, APP_ICONS, SwipeToCloseDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './help-faq-sheet.component.html',
  styleUrl: './help-faq-sheet.component.scss'
})
export class HelpFaqSheetComponent {
  private readonly profileService = inject(ProfileService);
  private readonly translationService = inject(TranslationService);
  private readonly cdr = inject(ChangeDetectorRef);

  userEmail = input.required<string>();
  userName = input<string>('');
  closeSheet = output<void>();

  expandedFaqId = signal<string | null>('1');

  readonly topics: readonly ContactTopic[] = [
    { id: 'app_issue', labelKey: 'faq.topicIssue' },
    { id: 'account', labelKey: 'faq.topicAccount' },
    { id: 'suggestion', labelKey: 'faq.topicSuggestion' }
  ];

  selectedTopicKey = signal<TranslationKey>('faq.topicIssue');
  messageText = signal<string>('');
  isSending = signal<boolean>(false);
  isSuccess = signal<boolean>(false);
  errorMessage = signal<string | null>(null);

  readonly faqList: readonly FaqItem[] = [
    { id: '1', questionKey: 'faq.q1', answerKey: 'faq.a1' },
    { id: '2', questionKey: 'faq.q2', answerKey: 'faq.a2' },
    { id: '3', questionKey: 'faq.q3', answerKey: 'faq.a3' },
    { id: '4', questionKey: 'faq.q4', answerKey: 'faq.a4' }
  ];

  toggleFaq(id: string): void {
    this.expandedFaqId.update(current => (current === id ? null : id));
  }

  selectTopic(labelKey: TranslationKey): void {
    this.selectedTopicKey.set(labelKey);
  }

  sendMessage(event: Event): void {
    event.preventDefault();
    const text = this.messageText().trim();
    if (!text) return;

    this.isSending.set(true);
    this.errorMessage.set(null);

    const payload: ContactMessageDto = {
      name: this.userName() || this.translationService.translate('profile.defaultUser'),
      email: this.userEmail(),
      subject: this.translationService.translate(this.selectedTopicKey()),
      message: text
    };

    this.profileService.sendContactMessage(payload).subscribe({
      next: () => {
        this.isSending.set(false);
        this.isSuccess.set(true);
        this.messageText.set('');
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.isSending.set(false);
        this.errorMessage.set(extractApiError(err, this.translationService.translate('contact.sendError')));
        this.cdr.markForCheck();
      }
    });
  }
}
