import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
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

type GsapLib = typeof import('gsap')['gsap'];

export interface EssenceMood {
  id: 'immunity' | 'energy' | 'calm' | 'care';
  labelKey: string;
  quoteKey: string;
  accent: string;
  accentGlow: string;
  secondary: string;
}

const ESSENCE_MOODS: EssenceMood[] = [
  {
    id: 'immunity',
    labelKey: 'SITE_LOCKED.ESSENCE_IMMUNITY_LABEL',
    quoteKey: 'SITE_LOCKED.ESSENCE_IMMUNITY_QUOTE',
    accent: '#a8e038',
    accentGlow: 'rgba(168, 224, 56, 0.34)',
    secondary: '#d4f979',
  },
  {
    id: 'energy',
    labelKey: 'SITE_LOCKED.ESSENCE_ENERGY_LABEL',
    quoteKey: 'SITE_LOCKED.ESSENCE_ENERGY_QUOTE',
    accent: '#ff9d3b',
    accentGlow: 'rgba(255, 157, 59, 0.34)',
    secondary: '#ffd27d',
  },
  {
    id: 'calm',
    labelKey: 'SITE_LOCKED.ESSENCE_CALM_LABEL',
    quoteKey: 'SITE_LOCKED.ESSENCE_CALM_QUOTE',
    accent: '#b794f4',
    accentGlow: 'rgba(183, 148, 244, 0.34)',
    secondary: '#e2d4ff',
  },
  {
    id: 'care',
    labelKey: 'SITE_LOCKED.ESSENCE_CARE_LABEL',
    quoteKey: 'SITE_LOCKED.ESSENCE_CARE_QUOTE',
    accent: '#34d399',
    accentGlow: 'rgba(52, 211, 153, 0.34)',
    secondary: '#a7f3d0',
  },
];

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
  @ViewChild('archPortal', { static: true }) archPortalRef?: ElementRef<HTMLElement>;
  @ViewChild('quoteEl') quoteRef?: ElementRef<HTMLElement>;
  @ViewChild('sparksLayer') sparksLayerRef?: ElementRef<HTMLElement>;

  readonly languageService = inject(LanguageService);
  private readonly toastService = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);
  private readonly isBrowser: boolean;

  readonly whatsappUrl = 'https://wa.me/201043674944';
  readonly supportEmail = 'vitatrexshop@gmail.com';
  readonly currentYear = new Date().getFullYear();
  readonly moods = ESSENCE_MOODS;

  activeMood: EssenceMood = ESSENCE_MOODS[0];

  private gsapLib?: GsapLib;
  private gsapCtx?: { revert: () => void };
  private ambientLoops: Array<{ pause: () => void; resume: () => void }> = [];
  private ephemeralSparks = new Set<HTMLElement>();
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
    this.ephemeralSparks.forEach((el) => el.remove());
    this.ephemeralSparks.clear();
    this.gsapCtx?.revert();
    this.ambientLoops = [];
  }

  toggleLanguage(): void {
    this.languageService.toggleLanguage();
  }

  cycleMood(): void {
    const idx = this.moods.findIndex((m) => m.id === this.activeMood.id);
    const next = this.moods[(idx + 1) % this.moods.length];
    this.selectMood(next);
  }

  selectMood(mood: EssenceMood): void {
    const sameMood = mood.id === this.activeMood.id;
    this.activeMood = mood;
    this.cdr.markForCheck();

    if (!this.isBrowser || this.prefersReducedMotion() || !this.gsapLib) return;
    this.playMoodPulse(sameMood);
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
      this.ambientLoops.forEach((t) => t.pause());
    } else {
      this.ambientLoops.forEach((t) => t.resume());
    }
  }

  private playMoodPulse(sameMood: boolean): void {
    const gsap = this.gsapLib;
    const portal = this.archPortalRef?.nativeElement;
    if (!gsap || !portal) return;

    this.ngZone.runOutsideAngular(() => {
      // Ripple shockwaves from medallion center
      const ripples = portal.querySelectorAll<HTMLElement>('.sl-ripple');
      if (ripples.length) {
        gsap.fromTo(
          ripples,
          { scale: 0.72, opacity: 0.75 },
          {
            scale: 2.25,
            opacity: 0,
            duration: 0.9,
            stagger: 0.14,
            ease: 'power2.out',
            overwrite: 'auto',
          }
        );
      }

      // Leaf emblem twist + elastic pop
      const leaf = portal.querySelector<HTMLElement>('.sl-core-leaf');
      if (leaf) {
        gsap.fromTo(
          leaf,
          { scale: 0.84, rotation: -12 },
          {
            scale: 1,
            rotation: sameMood ? 360 : 0,
            duration: 0.75,
            ease: 'back.out(1.9)',
            overwrite: 'auto',
          }
        );
      }

      // Smooth quote swap fade
      const quote = this.quoteRef?.nativeElement;
      if (quote && !sameMood) {
        gsap.fromTo(
          quote,
          { y: 10, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out', overwrite: 'auto' }
        );
      }

      // Radial botanical micro-sparks burst (cleaned up on completion)
      const layer = this.sparksLayerRef?.nativeElement;
      if (!layer) return;

      const count = 12;
      for (let i = 0; i < count; i++) {
        const spark = document.createElement('span');
        spark.className = 'sl-spark';
        spark.style.background =
          i % 2 === 0 ? this.activeMood.secondary : this.activeMood.accent;
        layer.appendChild(spark);
        this.ephemeralSparks.add(spark);

        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const dist = 62 + Math.random() * 58;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist;

        gsap.fromTo(
          spark,
          { x: 0, y: 0, scale: 0.4, opacity: 1 },
          {
            x: dx,
            y: dy,
            scale: 0,
            opacity: 0,
            duration: 0.7 + Math.random() * 0.3,
            ease: 'power3.out',
            onComplete: () => {
              spark.remove();
              this.ephemeralSparks.delete(spark);
            },
          }
        );
      }
    });
  }

  private initMotion(): void {
    const stage = this.stageRef?.nativeElement;
    const arch = this.archPortalRef?.nativeElement;
    if (!stage || !arch) return;

    if (this.prefersReducedMotion()) {
      return;
    }

    import('gsap')
      .then(({ gsap }) => {
        this.gsapLib = gsap;

        this.ngZone.runOutsideAngular(() => {
          this.gsapCtx = gsap.context(() => {
            // 1. Editorial entrance choreography
            const intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
            intro
              .from('.sl-topbar', { y: -16, opacity: 0, duration: 0.7 }, 0)
              .from(
                '.sl-eyebrow',
                { y: 16, opacity: 0, duration: 0.65 },
                0.08
              )
              .from(
                '.sl-headline-line',
                {
                  y: 28,
                  opacity: 0,
                  duration: 0.85,
                  stagger: 0.1,
                  clearProps: 'transform',
                },
                0.15
              )
              .from(
                '.sl-subtitle',
                { y: 18, opacity: 0, duration: 0.75, clearProps: 'transform' },
                0.32
              )
              .from(
                '.sl-actions',
                { y: 16, opacity: 0, duration: 0.7, clearProps: 'transform' },
                0.42
              )
              .from(
                arch,
                {
                  y: 30,
                  scale: 0.94,
                  opacity: 0,
                  duration: 0.95,
                  clearProps: 'transform',
                },
                0.18
              )
              .from(
                '.sl-mood-dock',
                { y: 14, opacity: 0, duration: 0.65, clearProps: 'transform' },
                0.48
              )
              .from('.sl-bottombar', { opacity: 0, duration: 0.6 }, 0.58);

            // 2. Continuous orbital rings & delicate leaf levitation
            const outerArc = gsap.to('.sl-orbit--outer', {
              rotation: 360,
              duration: 34,
              repeat: -1,
              ease: 'none',
            });
            const innerArc = gsap.to('.sl-orbit--inner', {
              rotation: -360,
              duration: 24,
              repeat: -1,
              ease: 'none',
            });
            const leafBreath = gsap.to('.sl-core-leaf', {
              y: -5,
              duration: 2.6,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });

            // 3. Ambient deep-emerald aura drift
            const aura1 = gsap.to('.sl-glow--primary', {
              xPercent: 7,
              yPercent: -5,
              scale: 1.07,
              duration: 8,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });
            const aura2 = gsap.to('.sl-glow--warm', {
              xPercent: -7,
              yPercent: 6,
              scale: 1.09,
              duration: 9.5,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });

            this.ambientLoops.push(intro, outerArc, innerArc, leafBreath, aura1, aura2);

            // 4. Desktop interactive magnetic 3D tilt + ambient cursor spotlight
            const hasFinePointer =
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(pointer: fine)').matches;

            if (hasFinePointer) {
              const spot = stage.querySelector<HTMLElement>('.sl-cursor-spot');
              const rotX = gsap.quickTo(arch, 'rotationX', {
                duration: 0.55,
                ease: 'power3.out',
              });
              const rotY = gsap.quickTo(arch, 'rotationY', {
                duration: 0.55,
                ease: 'power3.out',
              });
              const spotX = spot
                ? gsap.quickTo(spot, 'x', { duration: 0.45, ease: 'power3.out' })
                : null;
              const spotY = spot
                ? gsap.quickTo(spot, 'y', { duration: 0.45, ease: 'power3.out' })
                : null;

              const onPointerMove = (e: PointerEvent) => {
                const rect = stage.getBoundingClientRect();
                const nx = (e.clientX - rect.left) / rect.width - 0.5;
                const ny = (e.clientY - rect.top) / rect.height - 0.5;
                rotY(nx * 10);
                rotX(-ny * 10);
                spotX?.(e.clientX - rect.left);
                spotY?.(e.clientY - rect.top);
              };

              const onPointerLeave = () => {
                rotX(0);
                rotY(0);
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
        // Fallback silently if GSAP chunk fails
      });
  }
}
