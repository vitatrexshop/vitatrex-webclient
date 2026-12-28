import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnInit,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { combineLatest, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { SettingsService } from '../../../core/services/settings.service';
import { LanguageService } from '../../../core/services/language.service';
import { MarqueeSettings } from '../../../core/models/settings.model';
import { localizeArray } from '../../../core/utils/localize.util';

@Component({
  selector: 'app-announcement-bar',
  templateUrl: './announcement-bar.component.html',
  styleUrls: ['./announcement-bar.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnouncementBarComponent implements OnInit {
  private readonly settingsService = inject(SettingsService);
  private readonly languageService = inject(LanguageService);
  private readonly platformId = inject(PLATFORM_ID);

  @Input() speed = 28;
  @Input() isRtl: boolean | null = null;

  readonly marqueeSettings$: Observable<MarqueeSettings> =
    this.settingsService.getMarqueeSettings();

  readonly marqueeItems$: Observable<string[]> = combineLatest([
    this.marqueeSettings$,
    this.languageService.currentLang$,
  ]).pipe(
    map(([marquee, lang]) => {
      const localized = localizeArray(marquee, 'items', lang);
      const clean = (localized || []).map((item) => String(item || '').trim()).filter(Boolean);
      if (clean.length === 0) {
        return [];
      }
      const repeatCount = Math.max(4, Math.ceil(8 / clean.length));
      const repeated: string[] = [];
      for (let i = 0; i < repeatCount; i++) {
        repeated.push(...clean);
      }
      return repeated;
    })
  );

  ngOnInit(): void {
    if (this.isRtl === null && isPlatformBrowser(this.platformId)) {
      const docDir = document.documentElement.getAttribute('dir') || 'ltr';
      this.isRtl = docDir === 'rtl';
    }
  }
}
