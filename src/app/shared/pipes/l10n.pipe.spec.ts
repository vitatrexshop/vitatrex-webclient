import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { LanguageCode, LanguageService } from '../../core/services/language.service';
import { L10nPipe } from './l10n.pipe';

class MockLanguageService {
  private readonly _lang$ = new BehaviorSubject<LanguageCode>('ar');
  readonly currentLang$ = this._lang$.asObservable();
  get currentLang(): LanguageCode {
    return this._lang$.value;
  }
  setLanguage(lang: LanguageCode): void {
    this._lang$.next(lang);
  }
}

@Component({
  template: `
    <span class="title">{{ item | l10n:'name' }}</span>
    <span class="badge">{{ item | l10n:'badgeText':'DEFAULT_BADGE' }}</span>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OnPushHostComponent {
  item = {
    name: 'فيتامين المناعة',
    badgeText: '',
    translations: {
      en: {
        name: 'Immune Gummies',
        badgeText: '',
      },
    },
  };
}

describe('L10nPipe', () => {
  let langService: MockLanguageService;

  beforeEach(async () => {
    langService = new MockLanguageService();
    await TestBed.configureTestingModule({
      declarations: [L10nPipe, OnPushHostComponent],
      providers: [{ provide: LanguageService, useValue: langService }],
    }).compileComponents();
  });

  it('reactively updates an OnPush template when language toggles AR <-> EN without mutating entity ref', () => {
    const fixture = TestBed.createComponent(OnPushHostComponent);
    fixture.detectChanges();

    const titleEl = (): string =>
      (fixture.nativeElement.querySelector('.title')?.textContent || '').trim();
    const badgeEl = (): string =>
      (fixture.nativeElement.querySelector('.badge')?.textContent || '').trim();

    expect(titleEl()).toBe('فيتامين المناعة');
    expect(badgeEl()).toBe('DEFAULT_BADGE');

    langService.setLanguage('en');
    fixture.detectChanges();
    expect(titleEl()).toBe('Immune Gummies');

    langService.setLanguage('ar');
    fixture.detectChanges();
    expect(titleEl()).toBe('فيتامين المناعة');
  });
});
