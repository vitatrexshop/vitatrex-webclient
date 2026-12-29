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
import { PromoVideoSettings } from '../../../../core/models/settings.model';
import { environment } from '../../../../../environments/environment';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

@Component({
  selector: 'app-promo-video',
  templateUrl: './promo-video.component.html',
  styleUrls: ['./promo-video.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PromoVideoComponent implements OnInit, OnDestroy {
  @ViewChild('videoSection', { static: false }) sectionEl?: ElementRef<HTMLElement>;
  @ViewChild('videoFrame', { static: false }) frameEl?: ElementRef<HTMLElement>;
  @ViewChild('videoEl', { static: false }) videoEl?: ElementRef<HTMLVideoElement>;

  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly settings = inject(SettingsService);
  private readonly ngZone = inject(NgZone);

  private ctx?: gsap.Context;
  private intersectionObserver?: IntersectionObserver;
  private isBrowser: boolean;
  private userPausedManually = false;

  isLoading = true;
  isPlaying = false;
  isMuted = true;
  hasError = false;
  useFallbackVideo = false;
  useFallbackPoster = false;
  promoVideo: PromoVideoSettings | null = null;

  readonly defaultVideo =
    'https://res.cloudinary.com/pgal9rlm/video/upload/f_auto,q_auto/v1786502073/samples/cld-sample-video.mp4';
  readonly defaultPoster =
    'https://images.unsplash.com/photo-1550989460-0adf9ea622e2?auto=format&fit=crop&w=1200&q=80';

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngOnInit(): void {
    this.fetchData();
  }

  ngOnDestroy(): void {
    this.intersectionObserver?.disconnect();
    this.ctx?.revert();
    if (this.isBrowser) {
      ScrollTrigger.getAll().forEach((t) => t.kill());
    }
  }

  get isSectionActive(): boolean {
    return this.promoVideo?.isActive !== false;
  }

  fetchData(): void {
    this.isLoading = true;
    this.useFallbackVideo = false;
    this.useFallbackPoster = false;
    this.hasError = false;
    this.cdr.detectChanges();

    this.settings
      .getPromoVideoSettings()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (data) => {
          this.promoVideo = data;
          this.isLoading = false;
          this.verifyPosterAvailability();
          this.cdr.detectChanges();

          if (this.isBrowser && this.isSectionActive) {
            this.ngZone.runOutsideAngular(() => {
              requestAnimationFrame(() => {
                this.initScrollAnimation();
                this.setupViewportAutoplay();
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

  get videoUrl(): string {
    if (this.useFallbackVideo) {
      return this.defaultVideo;
    }
    const raw = this.promoVideo?.videoUrl?.trim();
    if (!raw) return this.defaultVideo;
    if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('blob:')) {
      return this.optimizeCloudinaryVideoUrl(raw);
    }
    if (raw.startsWith('/uploads')) return `${environment.mediaBaseUrl}${raw}`;
    if (raw.startsWith('uploads')) return `${environment.mediaBaseUrl}/${raw}`;
    return raw;
  }

  private optimizeCloudinaryVideoUrl(url: string): string {
    if (!url || !url.includes('res.cloudinary.com') || !url.includes('/video/upload/')) {
      return url;
    }
    if (url.includes('/video/upload/f_')) {
      return url;
    }
    return url.replace('/video/upload/', '/video/upload/f_auto,q_auto/');
  }

  private optimizeCloudinaryImageUrl(url: string, width = 1340): string {
    if (!url || !url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) {
      return url;
    }
    if (url.includes('f_auto')) return url;
    return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width}/`);
  }

  get posterUrl(): string {
    if (this.useFallbackPoster) {
      return '';
    }
    const raw = this.promoVideo?.posterImageUrl?.trim();
    if (!raw) return '';
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      return this.optimizeCloudinaryImageUrl(raw);
    }
    if (raw.startsWith('/uploads')) return `${environment.mediaBaseUrl}${raw}`;
    if (raw.startsWith('uploads')) return `${environment.mediaBaseUrl}/${raw}`;
    return raw;
  }

  private verifyPosterAvailability(): void {
    if (!this.isBrowser) return;
    const candidate = this.posterUrl;
    if (!candidate) return;
    const img = new Image();
    img.onerror = () => {
      this.useFallbackPoster = true;
      this.cdr.markForCheck();
    };
    img.src = candidate;
  }

  private setupViewportAutoplay(): void {
    if (!this.isBrowser || typeof IntersectionObserver === 'undefined') return;
    this.intersectionObserver?.disconnect();
    const target = this.frameEl?.nativeElement || this.videoEl?.nativeElement;
    if (!target) return;

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const vid = this.videoEl?.nativeElement;
          if (!vid) continue;
          if (entry.isIntersecting) {
            if (!this.userPausedManually && vid.paused) {
              this.ngZone.run(() => this.tryAutoplay());
            }
          } else if (!vid.paused) {
            vid.pause();
          }
        }
      },
      { threshold: 0.25 }
    );

    this.intersectionObserver.observe(target);
  }

  tryAutoplay(): void {
    const vid = this.videoEl?.nativeElement;
    if (!vid) return;
    vid.defaultMuted = true;
    vid.muted = true;
    this.isMuted = true;
    const playPromise = vid.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          this.isPlaying = true;
          this.hasError = false;
          this.cdr.markForCheck();
        })
        .catch(() => {
          this.isPlaying = false;
          this.cdr.markForCheck();
        });
    }
  }

  togglePlay(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const vid = this.videoEl?.nativeElement;
    if (!vid) return;

    if (vid.paused || vid.ended) {
      this.userPausedManually = false;
      if (this.hasError && !this.useFallbackVideo) {
        this.recoverWithFallbackVideo();
        return;
      }
      const playPromise = vid.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            this.isPlaying = true;
            this.hasError = false;
            this.cdr.markForCheck();
          })
          .catch(() => {
            vid.defaultMuted = true;
            vid.muted = true;
            this.isMuted = true;
            vid
              .play()
              .then(() => {
                this.isPlaying = true;
                this.hasError = false;
                this.cdr.markForCheck();
              })
              .catch(() => {
                if (!this.useFallbackVideo) {
                  this.recoverWithFallbackVideo();
                } else {
                  this.hasError = true;
                  this.cdr.markForCheck();
                }
              });
          });
      }
    } else {
      this.userPausedManually = true;
      vid.pause();
      this.isPlaying = false;
      this.cdr.markForCheck();
    }
  }

  toggleMute(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const vid = this.videoEl?.nativeElement;
    if (!vid) return;
    vid.muted = !vid.muted;
    this.isMuted = vid.muted;
    this.cdr.markForCheck();
  }

  onLoadedData(): void {
    this.hasError = false;
    this.cdr.markForCheck();
  }

  onPlay(): void {
    this.isPlaying = true;
    this.hasError = false;
    this.cdr.markForCheck();
  }

  onPause(): void {
    this.isPlaying = false;
    this.cdr.markForCheck();
  }

  onVideoEnded(): void {
    this.isPlaying = false;
    this.cdr.markForCheck();
  }

  onVideoError(): void {
    if (!this.useFallbackVideo) {
      this.recoverWithFallbackVideo();
      return;
    }
    this.hasError = true;
    this.isPlaying = false;
    this.cdr.markForCheck();
  }

  private recoverWithFallbackVideo(): void {
    this.useFallbackVideo = true;
    this.useFallbackPoster = true;
    this.hasError = false;
    this.cdr.detectChanges();

    const vid = this.videoEl?.nativeElement;
    if (vid) {
      vid.src = this.defaultVideo;
      vid.load();
      if (!this.userPausedManually) {
        this.tryAutoplay();
      }
    }
  }

  private initScrollAnimation(): void {
    if (!this.isBrowser || !this.sectionEl?.nativeElement) return;
    const section = this.sectionEl.nativeElement;

    this.ctx?.revert();

    this.ctx = gsap.context(() => {
      const container = section.querySelector<HTMLElement>('.promo-video-container');
      if (container) {
        gsap.fromTo(
          container,
          { opacity: 0.85, scale: 0.98, y: 15 },
          { opacity: 1, scale: 1, y: 0, duration: 0.6, ease: 'power2.out', clearProps: 'all' }
        );
      }

      const statementEl = section.querySelector<HTMLElement>('.promo-video-statement');
      if (statementEl) {
        gsap.fromTo(
          statementEl,
          { opacity: 0.85, y: 15 },
          { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out', clearProps: 'all' }
        );

        gsap.fromTo(
          '.sparkle-star',
          { scale: 0, opacity: 0, rotation: -45 },
          {
            scale: 1,
            opacity: 1,
            rotation: 0,
            duration: 0.6,
            stagger: 0.15,
            ease: 'back.out(2)',
            clearProps: 'all',
            scrollTrigger: { trigger: statementEl, start: 'top 95%', once: true },
          }
        );

        gsap.fromTo(
          '.swoosh-path',
          { strokeDashoffset: 180 },
          {
            strokeDashoffset: 0,
            duration: 0.75,
            ease: 'power2.out',
            clearProps: 'strokeDashoffset',
            scrollTrigger: { trigger: statementEl, start: 'top 95%', once: true },
          }
        );
      }
    }, section);
  }
}
