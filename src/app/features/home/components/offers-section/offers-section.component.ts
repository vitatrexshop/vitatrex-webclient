import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Inject,
  inject,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { Router } from '@angular/router';
import Swiper from 'swiper';
import { Navigation, Pagination, Autoplay } from 'swiper/modules';
import { PromotionService } from '../../../../core/services/promotion.service';
import { CartService } from '../../../../core/services/cart.service';
import { CartDrawerService } from '../../../../core/services/cart-drawer.service';
import { UnifiedPromotion, PromotionOffer, PromotionBundle } from '../../../../core/models/promotion.model';
import { Bundle } from '../../../../core/models/bundle.model';
import { environment } from '../../../../../environments/environment';

@Component({
  selector: 'app-offers-section',
  templateUrl: './offers-section.component.html',
  styleUrls: ['./offers-section.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class OffersSectionComponent implements AfterViewInit, OnDestroy {
  @ViewChild('offersSection', { static: false }) sectionEl?: ElementRef<HTMLElement>;
  @ViewChild('swiperEl', { static: false }) swiperEl?: ElementRef<HTMLElement>;

  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly promotionService = inject(PromotionService);
  private readonly cartService = inject(CartService);
  private readonly cartDrawer = inject(CartDrawerService);
  private readonly ngZone = inject(NgZone);
  private readonly router = inject(Router);

  private swiper?: Swiper;
  private readonly isBrowser: boolean;

  isLoading = true;
  isTransitioning = false;
  promotions: UnifiedPromotion[] = [];
  addingIds = new Set<string>();
  private bundleCache = new Map<string, Bundle>();

  private navTransitionTimer?: ReturnType<typeof setTimeout>;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  private resizeObserver?: ResizeObserver;

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngAfterViewInit(): void {
    this.fetchPromotions();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    if (this.navTransitionTimer) clearTimeout(this.navTransitionTimer);
    this.swiper?.destroy(true, true);
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.handleResize();
  }

  private handleResize(): void {
    if (!this.isBrowser || !this.swiper) return;
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      this.ngZone.runOutsideAngular(() => {
        if (this.swiper && !this.swiper.destroyed) {
          this.swiper.updateSize();
          this.swiper.updateSlides();
          this.swiper.updateProgress();
          this.swiper.update();
        }
      });
    }, 120);
  }

  private setupResizeObserver(): void {
    if (!this.isBrowser || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver?.disconnect();
    const el = this.swiperEl?.nativeElement;
    if (!el) return;
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(el);
  }

  // ─── Data ─────────────────────────────────────────────────────────────────

  private fetchPromotions(): void {
    this.isLoading = true;
    this.cdr.detectChanges();

    this.promotionService
      .getCombinedPromotions()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((data) => {
        this.bundleCache.clear();
        this.promotions = Array.isArray(data)
          ? data.filter((p) => p && p.isActive !== false)
          : [];
        this.promotions.forEach((p) => {
          if (p.type === 'bundle') {
            const id = p.id || p._id || '';
            this.bundleCache.set(id, this.buildRealBundle(p));
          }
        });

        this.isLoading = false;
        this.cdr.detectChanges();

        if (this.isBrowser && this.promotions.length > 0) {
          this.ngZone.runOutsideAngular(() => {
            requestAnimationFrame(() => this.initSwiper());
          });
        }
      });
  }

  // ─── Swiper Slider ────────────────────────────────────────────────────────

  private initSwiper(): void {
    const el = this.swiperEl?.nativeElement;
    if (!el) return;

    this.swiper?.destroy(true, true);

    this.swiper = new Swiper(el, {
      modules: [Navigation, Pagination, Autoplay],
      loop: false,
      rewind: this.promotions.length > 1,
      slidesPerView: 1,
      spaceBetween: 16,
      centeredSlides: false,
      speed: 450,
      grabCursor: true,
      preventInteractionOnTransition: true,
      threshold: 8,
      touchAngle: 45,
      resistanceRatio: 0.85,
      passiveListeners: true,
      touchEventsTarget: 'wrapper',
      watchSlidesProgress: true,
      observer: true,
      observeParents: true,
      observeSlideChildren: true,
      resizeObserver: true,
      updateOnWindowResize: true,
      autoplay: {
        delay: 5500,
        disableOnInteraction: false,
        pauseOnMouseEnter: true,
      },
      pagination: {
        el: el.querySelector<HTMLElement>('.offers-pagination') ?? undefined,
        clickable: true,
        dynamicBullets: true,
      },
      breakpoints: {
        0: { slidesPerView: 1, spaceBetween: 12, centeredSlides: false },
        768: { slidesPerView: 1, spaceBetween: 20, centeredSlides: false },
        1024: { slidesPerView: 1, spaceBetween: 24, centeredSlides: false },
      },
      on: {
        slideChangeTransitionStart: () => {
          this.ngZone.run(() => {
            this.isTransitioning = true;
            this.cdr.markForCheck();
          });
        },
        slideChangeTransitionEnd: () => {
          this.ngZone.run(() => {
            this.isTransitioning = false;
            this.cdr.markForCheck();
          });
        },
        touchStart: () => {
          if (this.swiper) {
            this.swiper.allowTouchMove = !this.isTransitioning;
          }
        },
        touchEnd: () => {
          if (this.swiper) {
            this.swiper.allowTouchMove = true;
          }
        },
      },
    });

    this.swiper.update();
    setTimeout(() => this.swiper?.update(), 100);
    this.setupResizeObserver();
  }

  onBundlePickerToggle(isOpen: boolean): void {
    if (!this.swiper?.autoplay) return;
    if (isOpen) {
      if (this.swiper.autoplay.running) this.swiper.autoplay.stop();
    } else if (!this.swiper.autoplay.running) {
      this.swiper.autoplay.start();
    }
  }

  // ─── Debounced Navigation Handlers ────────────────────────────────────────

  onNextClick(event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (this.isTransitioning || !this.swiper) return;
    this.lockTransition();
    this.swiper.slideNext(450);
  }

  onPrevClick(event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (this.isTransitioning || !this.swiper) return;
    this.lockTransition();
    this.swiper.slidePrev(450);
  }

  private lockTransition(duration = 480): void {
    this.isTransitioning = true;
    this.cdr.markForCheck();
    if (this.navTransitionTimer) clearTimeout(this.navTransitionTimer);
    this.navTransitionTimer = setTimeout(() => {
      this.isTransitioning = false;
      this.cdr.markForCheck();
    }, duration);
  }

  // ─── Offer Actions ────────────────────────────────────────────────────────

  goToOfferDetails(promo: UnifiedPromotion, event?: Event): void {
    if (event) event.stopPropagation();
    const identifier = promo.slug || promo.id || promo._id;
    if (!identifier) return;
    this.router.navigate(['/offers', identifier]);
  }

  handleAddToCart(promo: UnifiedPromotion, event?: Event): void {
    if (promo.type === 'offer') {
      this.addOfferToCart(promo as PromotionOffer, event);
    }
  }

  addOfferToCart(offer: PromotionOffer, event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const oId = offer.id || offer._id || '';
    if (this.addingIds.has(oId)) return;

    this.addingIds.add(oId);
    this.cdr.markForCheck();

    this.cartService.addOfferToCart(offer as any, 1);
    this.cartDrawer.open();

    setTimeout(() => {
      this.addingIds.delete(oId);
      this.cdr.markForCheck();
    }, 1200);
  }

  // ─── Template Helpers ─────────────────────────────────────────────────────

  asRealBundle(promo: UnifiedPromotion): Bundle {
    const id = promo.id || promo._id || '';
    const cached = this.bundleCache.get(id);
    if (cached) return cached;
    const built = this.buildRealBundle(promo);
    this.bundleCache.set(id, built);
    return built;
  }

  private buildRealBundle(promo: UnifiedPromotion): Bundle {
    const b = promo as PromotionBundle;
    const paid = b.paidProducts?.length ? b.paidProducts : b.allowedProducts ?? [];
    const gift = b.giftProducts?.length ? b.giftProducts : b.allowedProducts ?? [];
    return {
      _id: b._id || b.id,
      title: b.title,
      slug: b.slug,
      description: b.description || '',
      image: b.image || '',
      badgeText: b.badgeText ?? null,
      paidProducts: paid,
      giftProducts: gift,
      bundlePrice: b.bundlePrice ?? b.discountedPrice ?? 0,
      originalPrice: b.originalPrice ?? 0,
      discountPercentage: b.discountPercentage ?? 0,
      isActive: b.isActive,
      startDate: b.startDate ?? null,
      endDate: b.endDate ?? null,
      createdAt: b.createdAt ?? '',
      updatedAt: b.updatedAt ?? '',
    };
  }

  getOfferTheme(promo: UnifiedPromotion): 'immune' | 'iron' | 'sleep' {
    const text = `${promo.slug || ''} ${promo.title || ''} ${promo.badgeText || ''} ${promo.description || ''}`.toLowerCase();
    if (
      text.includes('immune') ||
      text.includes('مناعة') ||
      text.includes('وقاية') ||
      text.includes('green') ||
      text.includes('درع')
    ) {
      return 'immune';
    }
    if (
      text.includes('iron') ||
      text.includes('حديد') ||
      text.includes('دم') ||
      text.includes('energy') ||
      text.includes('طاقة') ||
      text.includes('نشاط') ||
      text.includes('red')
    ) {
      return 'iron';
    }
    return 'sleep';
  }

  private optimizeCloudinaryUrl(url: string, width = 1920): string {
    if (!url || !url.includes('res.cloudinary.com')) return url;
    const flags = `f_auto,q_auto:best,w_${width}`;
    if (url.includes('f_auto') || url.includes('q_')) return url;
    return url.replace('/image/upload/', `/image/upload/${flags}/`);
  }

  formatMediaUrl(url?: string): string {
    if (!url) return '';
    const raw = url.trim();
    if (
      raw.startsWith('http://') ||
      raw.startsWith('https://') ||
      raw.startsWith('blob:') ||
      raw.startsWith('assets/')
    ) {
      return this.optimizeCloudinaryUrl(raw, 1160);
    }
    if (raw.startsWith('/uploads')) return `${environment.mediaBaseUrl}${raw}`;
    if (raw.startsWith('uploads')) return `${environment.mediaBaseUrl}/${raw}`;
    return raw;
  }

  trackById(_: number, item: UnifiedPromotion): string {
    return item.id || item._id || '';
  }

  isAdding(promoId: string): boolean {
    return this.addingIds.has(promoId);
  }
}
