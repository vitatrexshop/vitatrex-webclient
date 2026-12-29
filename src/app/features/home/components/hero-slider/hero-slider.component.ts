import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Inject,
  inject,
  NgZone,
  OnInit,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SettingsService } from '../../../../core/services/settings.service';
import { LanguageService } from '../../../../core/services/language.service';
import { HeroSettings } from '../../../../core/models/settings.model';
import { TranslateService } from '@ngx-translate/core';
import { localizeField } from '../../../../core/utils/localize.util';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

@Component({
  selector: 'app-hero-slider',
  templateUrl: './hero-slider.component.html',
  styleUrls: ['./hero-slider.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroSliderComponent implements OnInit, OnDestroy {
  @ViewChild('heroWrapper', { static: false }) heroWrapperEl?: ElementRef<HTMLElement>;

  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr       = inject(ChangeDetectorRef);
  private readonly settingsService = inject(SettingsService);
  private readonly ngZone    = inject(NgZone);
  private readonly translate = inject(TranslateService);
  private readonly languageService = inject(LanguageService);

  private ctx?: gsap.Context;
  private isBrowser: boolean;

  isLoading    = true;
  heroSettings: HeroSettings | null = null;

  readonly defaultHeroImage =
    'https://images.unsplash.com/photo-1576602976047-174e57a47881?auto=format&fit=crop&w=1920&q=85';
  readonly defaultBrandName = 'Vitatrex';
  readonly defaultSlogan    =
    'فيتامينات طبيعية 100% بدون سكر مضاف — لصحة ونشاط عائلتك كل يوم';

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngOnInit(): void {
    this.fetchData();
    this.languageService.currentLang$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.markForCheck());
  }

  ngOnDestroy(): void {
    if (this.ctx) this.ctx.revert();
    if (this.isBrowser) {
      ScrollTrigger.getAll().forEach((t) => t.kill());
    }
  }

  // ──────────────────────────────────────────────────────────────
  fetchData(): void {
    this.isLoading = true;
    this.cdr.detectChanges();

    this.settingsService
      .getHeroSettings()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (settings) => {
          this.heroSettings = settings;
          this.isLoading    = false;
          this.cdr.detectChanges();
          if (this.isBrowser) {
            this.ngZone.runOutsideAngular(() => {
              requestAnimationFrame(() => {
                this.initScrollTriggerAnimations();
                ScrollTrigger.refresh();
              });
            });
          }
        },
        error: () => {
          this.isLoading = false;
          this.cdr.detectChanges();
        },
      });
  }

  /**
   * Injects Cloudinary auto-format and high-fidelity quality flags into any
   * Cloudinary URL so the CDN delivers crisp, non-degraded WebP/PNG assets
   * tailored to high-density Retina viewports.
   */
  private optimizeCloudinaryUrl(url: string, width = 1920): string {
    if (!url || !url.includes('res.cloudinary.com')) return url;
    const flags = `f_auto,q_auto:best,w_${width}`;
    // Avoid double-injecting if flags are already present
    if (url.includes('f_auto') || url.includes('q_')) return url;
    return url.replace('/image/upload/', `/image/upload/${flags}/`);
  }

  get heroImageUrl(): string {
    const raw = this.heroSettings?.heroImageUrl?.trim() || this.defaultHeroImage;
    return this.optimizeCloudinaryUrl(raw, 3840);
  }

  get heroMobileImageUrl(): string {
    const raw =
      this.heroSettings?.heroMobileImageUrl?.trim() ||
      this.heroSettings?.heroImageUrl?.trim() ||
      this.defaultHeroImage;
    return this.optimizeCloudinaryUrl(raw, 1600);
  }

  get brandName(): string {
    return localizeField(
      this.heroSettings,
      'brandName',
      this.languageService.currentLang,
      this.defaultBrandName
    );
  }
  get slogan(): string {
    return localizeField(
      this.heroSettings,
      'slogan',
      this.languageService.currentLang,
      this.translate.instant('HERO.DESCRIPTION_DEFAULT')
    );
  }

  private initScrollTriggerAnimations(): void {
    if (!this.isBrowser || !this.heroWrapperEl?.nativeElement) return;
    const wrapper = this.heroWrapperEl.nativeElement;

    if (this.ctx) this.ctx.revert();
    ScrollTrigger.getAll().forEach((t) => t.kill());

    this.ctx = gsap.context(() => {
      const brandEl = wrapper.querySelector<HTMLElement>('.hero-brand');
      if (brandEl) {
        gsap.fromTo(
          brandEl,
          { opacity: 0.85, letterSpacing: '2px' },
          { opacity: 1, letterSpacing: '0px', duration: 0.8, ease: 'power2.out', clearProps: 'all' }
        );
      }

      const sloganEl = wrapper.querySelector<HTMLElement>('.hero-slogan');
      if (sloganEl) {
        gsap.fromTo(
          sloganEl,
          { opacity: 0.85 },
          { opacity: 1, duration: 0.6, delay: 0.2, ease: 'power2.out', clearProps: 'all' }
        );
      }

      const bannerEl = wrapper.querySelector<HTMLElement>('.hero-banner-frame');
      if (bannerEl) {
        gsap.fromTo(
          bannerEl,
          { opacity: 0.85, y: 15, scale: 0.99 },
          { opacity: 1, y: 0, scale: 1, duration: 0.7, delay: 0.1, ease: 'power2.out', clearProps: 'all' }
        );
      }

      const manifestoEl = wrapper.querySelector<HTMLElement>('.hero-manifesto-strip');
      if (manifestoEl) {
        gsap.fromTo(
          manifestoEl,
          { opacity: 0.85, y: 15 },
          { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out', clearProps: 'all' }
        );
        const arrowLoopEl = manifestoEl.querySelector<SVGElement>('.arrow-loop');
        if (arrowLoopEl) {
          gsap.fromTo(
            arrowLoopEl,
            { strokeDashoffset: 300 },
            {
              strokeDashoffset: 0,
              duration: 0.85,
              ease: 'power2.out',
              clearProps: 'strokeDashoffset',
              scrollTrigger: { trigger: manifestoEl, start: 'top 95%', once: true },
            }
          );
        }
        const arrowHeadEl = manifestoEl.querySelector<SVGElement>('.arrow-head');
        if (arrowHeadEl) {
          gsap.fromTo(
            arrowHeadEl,
            { scale: 0, opacity: 0, transformOrigin: '91px 63px' },
            {
              scale: 1,
              opacity: 1,
              duration: 0.45,
              ease: 'back.out(2.4)',
              clearProps: 'all',
              scrollTrigger: { trigger: manifestoEl, start: 'top 95%', once: true },
            }
          );
        }
      }
    }, wrapper);
  }
}

