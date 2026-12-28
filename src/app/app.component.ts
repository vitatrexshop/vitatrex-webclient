import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { filter, takeUntil } from 'rxjs/operators';
import { LanguageService } from './core/services/language.service';
import { AnalyticsService } from './core/services/analytics.service';
import { SettingsService } from './core/services/settings.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent implements OnInit, OnDestroy {
  readonly title = 'Vitatrex';

  private readonly languageService = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly analytics = inject(AnalyticsService);
  private readonly settingsService = inject(SettingsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroy$ = new Subject<void>();

  isSiteLocked = this.settingsService.isSiteLocked;
  private lastSettingsRefreshAt = Date.now();

  private readonly onWindowFocus = () => this.refreshLockStateThrottled();
  private readonly onVisibilityChange = () => {
    if (typeof document !== 'undefined' && !document.hidden) {
      this.refreshLockStateThrottled();
    }
  };

  ngOnInit(): void {
    this.settingsService.siteLocked$
      .pipe(takeUntil(this.destroy$))
      .subscribe((locked) => {
        const changed = this.isSiteLocked !== locked;
        this.isSiteLocked = locked;
        this.cdr.markForCheck();
        if (changed) {
          this.router.navigateByUrl('/', { replaceUrl: true });
        }
      });

    if (isPlatformBrowser(this.platformId)) {
      window.addEventListener('focus', this.onWindowFocus, { passive: true });
      document.addEventListener('visibilitychange', this.onVisibilityChange, { passive: true });
    }

    this.router.events
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => {
        if (event instanceof NavigationStart) {
          this.refreshLockStateThrottled();
        } else if (event instanceof NavigationEnd) {
          this.analytics.trackPageView(
            event.urlAfterRedirects,
            typeof document !== 'undefined' ? document.title : this.title
          );
        }
      });
  }

  private refreshLockStateThrottled(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const now = Date.now();
    if (now - this.lastSettingsRefreshAt < 3500) return;
    this.lastSettingsRefreshAt = now;
    this.settingsService.refreshStoreSettings().subscribe();
  }

  ngOnDestroy(): void {
    if (isPlatformBrowser(this.platformId)) {
      window.removeEventListener('focus', this.onWindowFocus);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.destroy$.next();
    this.destroy$.complete();
  }
}
