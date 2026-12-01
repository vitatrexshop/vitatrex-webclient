import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Inject,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  inject,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { LanguageService } from '../../core/services/language.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-site-locked',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './site-locked.component.html',
  styleUrls: ['./site-locked.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SiteLockedComponent implements AfterViewInit, OnDestroy {
  @ViewChild('stage', { static: true }) stageRef?: ElementRef<HTMLElement>;
  @ViewChild('card', { static: true }) cardRef?: ElementRef<HTMLElement>;

  readonly languageService = inject(LanguageService);
  private readonly toastService = inject(ToastService);
  private readonly ngZone = inject(NgZone);
  private readonly isBrowser: boolean;

  readonly whatsappUrl = 'https://wa.me/201043674944';
  readonly supportEmail = 'vitatrexshop@gmail.com';
  readonly currentYear = new Date().getFullYear();

  private gsapCtx?: { revert: () => void };
  private gsapTimelineList: Array<{ pause: () => void; resume: () => void }> = [];
  private removePointerListeners?: () => void;
  private readonly onVisibilityChange = () => this.handleVisibilityChange();

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.initMotion();
  }

  ngOnDestroy(): void {
    if (this.isBrowser) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.removePointerListeners?.();
    this.gsapCtx?.revert();
    this.gsapTimelineList = [];
  }

  toggleLanguage(): void {
    this.languageService.toggleLanguage();
  }

  copyEmail(): void {
    if (!this.isBrowser) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(this.supportEmail)
        .then(() => {
          this.toastService.success(
            this.languageService.instant('SITE_LOCKED.EMAIL_COPIED')
          );
        })
        .catch(() => {
          window.location.href = `mailto:${this.supportEmail}`;
        });
    } else {
      window.location.href = `mailto:${this.supportEmail}`;
    }
  }

  private prefersReducedMotion(): boolean {
    if (!this.isBrowser || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private handleVisibilityChange(): void {
    if (document.hidden) {
      this.gsapTimelineList.forEach((t) => t.pause());
    } else {
      this.gsapTimelineList.forEach((t) => t.resume());
    }
  }

  private initMotion(): void {
    const stage = this.stageRef?.nativeElement;
    const card = this.cardRef?.nativeElement;
    if (!stage || !card) return;

    if (this.prefersReducedMotion()) {
      stage.classList.add('is-motion-ready');
      return;
    }

    import('gsap')
      .then(({ gsap }) => {
        this.ngZone.runOutsideAngular(() => {
          this.gsapCtx = gsap.context(() => {
            stage.classList.add('is-motion-ready');

            // 1. Staggered editorial entrance timeline
            const intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
            intro
              .fromTo(
                '.sl-topbar',
                { y: -18, opacity: 0 },
                { y: 0, opacity: 1, duration: 0.7 },
                0
              )
              .fromTo(
                card,
                { y: 34, scale: 0.96, opacity: 0 },
                { y: 0, scale: 1, opacity: 1, duration: 0.9, clearProps: 'transform' },
                0.08
              )
              .fromTo(
                '.sl-emblem',
                { scale: 0.72, opacity: 0 },
                { scale: 1, opacity: 1, duration: 0.85, ease: 'back.out(1.6)' },
                0.18
              )
              .fromTo(
                '.sl-anim-item',
                { y: 22, opacity: 0 },
                {
                  y: 0,
                  opacity: 1,
                  duration: 0.75,
                  stagger: 0.09,
                  clearProps: 'transform',
                },
                0.28
              )
              .fromTo(
                '.sl-pillar',
                { y: 16, opacity: 0 },
                {
                  y: 0,
                  opacity: 1,
                  duration: 0.65,
                  stagger: 0.08,
                  clearProps: 'transform',
                },
                0.55
              )
              .fromTo(
                '.sl-footer',
                { opacity: 0 },
                { opacity: 1, duration: 0.6 },
                0.75
              );

            // 2. Continuous orbital rings & emblem levitation
            const outerRing = gsap.to('.sl-ring--outer', {
              rotation: 360,
              duration: 28,
              repeat: -1,
              ease: 'none',
            });
            const innerRing = gsap.to('.sl-ring--inner', {
              rotation: -360,
              duration: 20,
              repeat: -1,
              ease: 'none',
            });
            const leafFloat = gsap.to('.sl-leaf-img', {
              y: -5,
              rotation: 3,
              duration: 2.8,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });

            // 3. Ambient emerald/lime aurora drift
            const glowA = gsap.to('.sl-aura--1', {
              xPercent: 8,
              yPercent: -6,
              scale: 1.08,
              duration: 7,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });
            const glowB = gsap.to('.sl-aura--2', {
              xPercent: -9,
              yPercent: 7,
              scale: 1.1,
              duration: 8.5,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });

            // 4. Floating botanical leaf silhouettes in backdrop
            const leaves = gsap.utils.toArray<HTMLElement>('.sl-bg-leaf');
            leaves.forEach((leaf, i) => {
              const drift = gsap.to(leaf, {
                y: i % 2 === 0 ? -18 : 18,
                x: i % 2 === 0 ? 12 : -12,
                rotation: i % 2 === 0 ? 14 : -14,
                duration: 4.5 + i * 0.9,
                repeat: -1,
                yoyo: true,
                ease: 'sine.inOut',
              });
              this.gsapTimelineList.push(drift);
            });

            // 5. Kinetic shimmer sweep inside the progress bar
            const shimmer = gsap.fromTo(
              '.sl-progress-shimmer',
              { xPercent: -120 },
              {
                xPercent: 240,
                duration: 2.2,
                repeat: -1,
                repeatDelay: 0.9,
                ease: 'power2.inOut',
              }
            );

            this.gsapTimelineList.push(
              intro,
              outerRing,
              innerRing,
              leafFloat,
              glowA,
              glowB,
              shimmer
            );

            // 6. Subtle cursor magnetic aura on fine pointers (desktop only)
            const hasFinePointer =
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(pointer: fine)').matches;

            if (hasFinePointer) {
              const moveCardX = gsap.quickTo(card, 'rotationY', {
                duration: 0.6,
                ease: 'power3.out',
              });
              const moveCardY = gsap.quickTo(card, 'rotationX', {
                duration: 0.6,
                ease: 'power3.out',
              });

              const onPointerMove = (e: PointerEvent) => {
                const rect = stage.getBoundingClientRect();
                const nx = (e.clientX - rect.left) / rect.width - 0.5;
                const ny = (e.clientY - rect.top) / rect.height - 0.5;
                moveCardX(nx * 4);
                moveCardY(-ny * 4);
              };

              const onPointerLeave = () => {
                moveCardX(0);
                moveCardY(0);
              };

              stage.addEventListener('pointermove', onPointerMove, { passive: true });
              stage.addEventListener('pointerleave', onPointerLeave, { passive: true });
              this.removePointerListeners = () => {
                stage.removeEventListener('pointermove', onPointerMove);
                stage.removeEventListener('pointerleave', onPointerLeave);
              };
            }
          }, stage);
        });
      })
      .catch(() => {
        stage.classList.add('is-motion-ready');
      });
  }
}
