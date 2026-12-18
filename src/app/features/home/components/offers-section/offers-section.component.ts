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
import { LanguageService } from '../../../../core/services/language.service';
import { localizeField } from '../../../../core/utils/localize.util';
import { UnifiedPromotion, PromotionOffer, PromotionBundle } from '../../../../core/models/promotion.model';
import { Bundle } from '../../../../core/models/bundle.model';
import { environment } from '../../../../../environments/environment';

export interface OfferProductChip {
  name: string;
  shortName: string;
  image: string;
  variantCount: number | null;
  quantity: number;
}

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
  private readonly languageService = inject(LanguageService);
  private readonly ngZone = inject(NgZone);
  private readonly router = inject(Router);

  private swiper?: Swiper;
  private readonly isBrowser: boolean;

  isLoading = true;
  isTransitioning = false;
  promotions: UnifiedPromotion[] = [];
  addingIds = new Set<string>();
  private bundleCache = new Map<string, Bundle>();
  private activeImageIdx = new Map<string, number>();
  private chipsCache = new Map<string, OfferProductChip[]>();
  private imagesCache = new Map<string, string[]>();

  private navTransitionTimer?: ReturnType<typeof setTimeout>;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  private resizeObserver?: ResizeObserver;

  get isRtl(): boolean {
    return this.languageService.isRtl;
  }

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
    this.languageService.currentLang$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lang) => {
        this.chipsCache.clear();
        if (this.isBrowser && this.swiper && !this.swiper.destroyed) {
          this.ngZone.runOutsideAngular(() => {
            this.swiper?.changeLanguageDirection(lang === 'ar' ? 'rtl' : 'ltr');
            this.swiper?.update();
          });
        }
        this.cdr.markForCheck();
      });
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
        this.chipsCache.clear();
        this.imagesCache.clear();
        this.activeImageIdx.clear();

        this.promotions = Array.isArray(data)
          ? data.filter((p) => p && p.isActive !== false)
          : [];

        this.promotions.forEach((p) => {
          const id = p.id || p._id || '';
          if (p.type === 'bundle') {
            this.bundleCache.set(id, this.buildRealBundle(p));
          } else if (p.type === 'offer') {
            this.chipsCache.set(id, this.buildProductChips(p));
            this.imagesCache.set(id, this.buildOfferGallery(p));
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

  getOfferImages(promo: UnifiedPromotion): string[] {
    const id = promo.id || promo._id || '';
    const cached = this.imagesCache.get(id);
    if (cached) return cached;
    const built = this.buildOfferGallery(promo);
    this.imagesCache.set(id, built);
    return built;
  }

  getActiveImageIndex(promo: UnifiedPromotion): number {
    const id = promo.id || promo._id || '';
    return this.activeImageIdx.get(id) ?? 0;
  }

  getActiveOfferImage(promo: UnifiedPromotion): string {
    const imgs = this.getOfferImages(promo);
    const idx = this.getActiveImageIndex(promo);
    return imgs[idx] || imgs[0] || promo.image || '';
  }

  selectOfferImage(promo: UnifiedPromotion, index: number, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const id = promo.id || promo._id || '';
    this.activeImageIdx.set(id, index);
    this.cdr.markForCheck();
  }

  getOfferProductChips(promo: UnifiedPromotion): OfferProductChip[] {
    const id = promo.id || promo._id || '';
    const cacheKey = `${this.languageService.currentLang}:${id}`;
    const cached = this.chipsCache.get(cacheKey);
    if (cached) return cached;
    if (promo.type !== 'offer') return [];
    const built = this.buildProductChips(promo);
    this.chipsCache.set(cacheKey, built);
    return built;
  }

  getTotalOfferBottles(promo: UnifiedPromotion): number {
    if (promo.type !== 'offer' || !Array.isArray(promo.items)) return 0;
    return promo.items.reduce((sum, ci) => sum + Math.max(1, Number(ci?.quantity) || 1), 0);
  }

  getOfferSavings(promo: UnifiedPromotion): number {
    return Math.max(0, (Number(promo.originalPrice) || 0) - (Number(promo.discountedPrice) || 0));
  }

  private buildOfferGallery(promo: UnifiedPromotion): string[] {
    const list: string[] = [];
    const seen = new Set<string>();
    const candidates = [promo.image, ...(Array.isArray(promo.images) ? promo.images : [])];
    for (const raw of candidates) {
      const trimmed = String(raw || '').trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }
    return list;
  }

  private buildProductChips(promo: PromotionOffer): OfferProductChip[] {
    if (!Array.isArray(promo.items)) return [];
    const chips: OfferProductChip[] = [];
    for (const ci of promo.items) {
      if (!ci?.product || typeof ci.product !== 'object') continue;
      const prod: any = ci.product;
      const fullName = localizeField(prod, 'name', this.languageService.currentLang).trim();
      if (!fullName) continue;
      const shortName = fullName.replace(/^vitatrex\s+/i, '').trim() || fullName;
      const img = String(prod.image || (Array.isArray(prod.images) ? prod.images[0] : '') || '').trim();
      const fallbackVariant = Array.isArray(prod.variants) && prod.variants.length > 0 ? prod.variants[0]?.count : null;
      const resolvedCount = Number(ci.variantCount) || Number(fallbackVariant) || null;
      chips.push({
        name: fullName,
        shortName,
        image: img,
        variantCount: resolvedCount,
        quantity: Math.max(1, Number(ci.quantity) || 1),
      });
    }
    return chips;
  }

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
      translations: b.translations,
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
