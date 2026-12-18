import { ChangeDetectorRef, OnDestroy, Pipe, PipeTransform, inject } from '@angular/core';
import { Subscription } from 'rxjs';
import { LanguageCode, LanguageService } from '../../core/services/language.service';
import { localizeField } from '../../core/utils/localize.util';

/**
 * Reactive localization pipe for dynamic API fields.
 * Updates OnPush views in 0ms whenever LanguageService switches AR <-> EN.
 * Usage: `{{ product | l10n:'name' }}` or `{{ bundle | l10n:'badgeText':('SHOP.CUSTOM_BUNDLE' | translate) }}`
 */
@Pipe({
  name: 'l10n',
  pure: false,
})
export class L10nPipe implements PipeTransform, OnDestroy {
  private readonly languageService = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);
  private currentLang: LanguageCode = this.languageService.currentLang;
  private readonly sub: Subscription;

  constructor() {
    this.sub = this.languageService.currentLang$.subscribe((lang) => {
      if (this.currentLang !== lang) {
        this.currentLang = lang;
        this.cdr.markForCheck();
      }
    });
  }

  transform(entity: any, field = 'name', fallback = ''): string {
    return localizeField(entity, field, this.currentLang, fallback);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
