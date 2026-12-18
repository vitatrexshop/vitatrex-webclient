import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Inject,
  inject,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  PLATFORM_ID,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { BundleService } from '../../../core/services/bundle.service';
import { ProductService } from '../../../core/services/product.service';
import { CartService } from '../../../core/services/cart.service';
import { CartDrawerService } from '../../../core/services/cart-drawer.service';
import { LanguageService } from '../../../core/services/language.service';
import { ToastService } from '../../../core/services/toast.service';
import { Bundle } from '../../../core/models/bundle.model';
import { Product, Variant } from '../../../core/models/product.model';
import { environment } from '../../../../environments/environment';
import {
  extractDominantProductColor,
  getInitialProductColor,
  hasExplicitProductColor,
  ProductColorPair,
} from '../../utils/product-color.util';

type GsapModule = typeof import('gsap')['gsap'];

const PLACEHOLDER_BOTTLE_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 265 440" fill="none">
      <rect x="88" y="24" width="89" height="44" rx="12" fill="#8EC826"/>
      <rect x="74" y="64" width="117" height="24" rx="8" fill="#567E14"/>
      <rect x="46" y="88" width="173" height="318" rx="34" fill="#E4F8C9" stroke="#8EC826" stroke-width="6"/>
      <rect x="66" y="160" width="133" height="170" rx="18" fill="#FFFFFF" opacity="0.85"/>
      <circle cx="132" cy="245" r="32" fill="#A8E038" opacity="0.45"/>
    </svg>`
  );

@Component({
  selector: 'app-bundle-card',
  templateUrl: './bundle-card.component.html',
  styleUrls: ['./bundle-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BundleCardComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  @ViewChild('sectionRoot') sectionRoot?: ElementRef<HTMLElement>;
  @ViewChild('pickerHost') pickerHost?: ElementRef<HTMLElement>;
  @ViewChild('pickerOverlay') pickerOverlay?: ElementRef<HTMLElement>;
  @ViewChild('pickerPanel') pickerPanel?: ElementRef<HTMLElement>;
  @ViewChild('pickerCloseBtn') pickerCloseBtn?: ElementRef<HTMLButtonElement>;

  /** Standalone modal builder mode (used from Shop page) */
  @Input() modalBundle: Bundle | null = null;
  /** Embedded mode (used inside OffersSectionComponent slider) */
  @Input() embeddedBundle: Bundle | null = null;
  @Input() inSlider = false;

  @Output() closeModal = new EventEmitter<void>();
  @Output() pickerOpenChange = new EventEmitter<boolean>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);
  private readonly bundleService = inject(BundleService);
  private readonly productService = inject(ProductService);
  private readonly cartService = inject(CartService);
  private readonly cartDrawer = inject(CartDrawerService);
  private readonly toastService = inject(ToastService);
  readonly languageService = inject(LanguageService);

  private readonly isBrowser: boolean;

  isLoading = true;
  hasError = false;
  bundles: Bundle[] = [];
  private catalogMap = new Map<string, Product>();

  // Per-bundle reactive UI state
  selectedSlots = new Map<string, (Product | null)[]>();
  activeSlotIdx = new Map<string, number>();
  showModal = new Map<string, boolean>();
  isAdding = new Map<string, boolean>();
  addedSuccess = new Map<string, boolean>();
  lockedHintBundleId: string | null = null;
  private lockedHintTimer?: ReturnType<typeof setTimeout>;

  // Tracking state for transition animations (gift unlock + completion confetti)
  private wasGiftUnlocked = new Map<string, boolean>();
  private wasCompleted = new Map<string, boolean>();
  private lastRefreshAt = new Map<string, number>();

  // Product color cache (keyed by productId)
  private productColors = new Map<string, ProductColorPair>();
  private colorExtracting = new Set<string>();
  private failedImageUrls = new Set<string>();

  // GSAP & observer lifecycle
  private gsapLib: GsapModule | null = null;
  private gsapLoadingPromise: Promise<GsapModule | null> | null = null;
  private intersectionObs?: IntersectionObserver;
  private entrancePlayed = false;
  private activeTweens = new Set<gsap.core.Tween | gsap.core.Timeline>();
  private closingModalTween?: gsap.core.Timeline;
  private ephemeralNodes = new Set<HTMLElement>();

  // Dialog a11y & scroll lock state
  private lastFocusedEl: HTMLElement | null = null;
  private activePickerBundleId: string | null = null;
  private prevBodyOverflow = '';
  private prevHtmlOverflow = '';
  private prevBodyPaddingInlineEnd = '';
  private scrollLockedByPicker = false;
  private scrollLockedByBuilder = false;
  private portalMovedToBody = false;

  private readonly onVisibilityChangeBound = () => this.handleVisibilityChange();

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  ngOnInit(): void {
    if (this.isBrowser) {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    }

    if (this.modalBundle) {
      this.initProvidedBundle(this.modalBundle, true);
    } else if (this.embeddedBundle) {
      this.initProvidedBundle(this.embeddedBundle, false);
    } else {
      this.fetchBundles();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['modalBundle'] && this.modalBundle) {
      this.initProvidedBundle(this.modalBundle, true);
    } else if (changes['embeddedBundle'] && this.embeddedBundle) {
      this.initProvidedBundle(this.embeddedBundle, false);
    }
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;

    // Move picker portal host to document.body so Swiper transforms never clip fixed modal
    if (this.inSlider && this.pickerHost?.nativeElement && !this.portalMovedToBody) {
      document.body.appendChild(this.pickerHost.nativeElement);
      this.portalMovedToBody = true;
    }

    if (this.modalBundle) {
      this.ensureGsap().then(() => this.playEntrance());
    } else {
      this.setupIntersectionObserver();
    }
  }

  ngOnDestroy(): void {
    if (this.lockedHintTimer) clearTimeout(this.lockedHintTimer);
    this.intersectionObs?.disconnect();
    if (this.isBrowser) {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
      this.unlockBodyScroll('all');
      if (this.portalMovedToBody && this.pickerHost?.nativeElement) {
        this.pickerHost.nativeElement.remove();
      }
    }
    this.cleanupAnimations();
  }

  // ─── Keyboard & Focus Trap ────────────────────────────────────────────────

  @HostListener('document:keydown', ['$event'])
  handleDocumentKeydown(event: KeyboardEvent): void {
    if (this.activePickerBundleId && this.isModalOpen(this.activePickerBundleId)) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeModalForSlot(this.activePickerBundleId);
        return;
      }
      if (event.key === 'Tab') {
        this.trapFocusInPicker(event);
      }
      return;
    }

    if (event.key === 'Escape' && this.modalBundle) {
      event.preventDefault();
      this.closeBuilderModal();
    }
  }

  private trapFocusInPicker(event: KeyboardEvent): void {
    const panel = this.pickerPanel?.nativeElement;
    if (!panel) return;
    const focusables = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey && (active === first || !panel.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  // ─── Data Fetching & Hydration ────────────────────────────────────────────

  retryLoad(): void {
    this.fetchBundles();
  }

  private initProvidedBundle(bundle: Bundle, isModal: boolean): void {
    const normalized = this.hydrateBundleProducts(bundle);
    this.bundles = [normalized];
    this.ensureBundleState(normalized._id);
    if (!this.lastRefreshAt.has(normalized._id)) {
      this.lastRefreshAt.set(normalized._id, Date.now());
    }
    this.isLoading = false;
    this.hasError = false;
    this.warmProductColors(normalized);

    if (isModal && this.isBrowser) {
      this.lockBodyScroll('builder');
    }

    // If any product reference was an unpopulated ID string, fetch catalog to resolve it
    if (this.needsCatalogHydration(normalized)) {
      this.productService
        .getProducts()
        .pipe(catchError(() => of([])), takeUntilDestroyed(this.destroyRef))
        .subscribe((products) => {
          products.forEach((p) => this.catalogMap.set(p._id, p));
          this.bundles = [this.hydrateBundleProducts(normalized)];
          this.warmProductColors(this.bundles[0]);
          this.cdr.markForCheck();
        });
    }

    this.cdr.markForCheck();
  }

  private fetchBundles(): void {
    this.isLoading = true;
    this.hasError = false;
    this.cdr.markForCheck();

    forkJoin({
      bundles: this.bundleService.getBundles(),
      products: this.productService.getProducts().pipe(catchError(() => of([]))),
    })
      .pipe(
        catchError(() => {
          this.hasError = true;
          this.isLoading = false;
          this.cdr.markForCheck();
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((res) => {
        if (!res) return;
        res.products.forEach((p) => this.catalogMap.set(p._id, p));

        const hydrated = (res.bundles ?? [])
          .filter((b) => b && b.isActive !== false)
          .map((b) => this.hydrateBundleProducts(b))
          .filter(
            (b) =>
              this.getPaidProducts(b).length > 0 &&
              this.getGiftProducts(b).length > 0
          );

        this.bundles = hydrated;
        this.bundles.forEach((b) => {
          this.ensureBundleState(b._id);
          this.lastRefreshAt.set(b._id, Date.now());
          this.warmProductColors(b);
        });

        this.isLoading = false;
        this.hasError = false;
        this.cdr.markForCheck();

        if (this.isBrowser && !this.entrancePlayed) {
          requestAnimationFrame(() => this.setupIntersectionObserver());
        }
      });
  }

  private needsCatalogHydration(bundle: Bundle): boolean {
    const all = [...(bundle.paidProducts ?? []), ...(bundle.giftProducts ?? [])];
    return all.some((item) => typeof item === 'string');
  }

  private hydrateBundleProducts(bundle: Bundle): Bundle {
    const resolveList = (list: (string | Product)[] = []): Product[] =>
      list
        .map((item) => {
          if (typeof item === 'object' && item !== null) return item;
          if (typeof item === 'string') return this.catalogMap.get(item);
          return undefined;
        })
        .filter((p): p is Product => Boolean(p));

    return {
      ...bundle,
      paidProducts: resolveList(bundle.paidProducts),
      giftProducts: resolveList(bundle.giftProducts),
    };
  }

  private ensureBundleState(bundleId: string): void {
    if (!this.selectedSlots.has(bundleId)) {
      this.selectedSlots.set(bundleId, [null, null, null]);
    }
    if (!this.wasGiftUnlocked.has(bundleId)) {
      this.wasGiftUnlocked.set(bundleId, false);
    }
    if (!this.wasCompleted.has(bundleId)) {
      this.wasCompleted.set(bundleId, false);
    }
  }

  // ─── Pool, Variants & Stock Helpers ───────────────────────────────────────

  getPaidProducts(bundle: Bundle): Product[] {
    return (bundle.paidProducts ?? []).filter(
      (p): p is Product => typeof p === 'object' && p !== null
    );
  }

  getGiftProducts(bundle: Bundle): Product[] {
    return (bundle.giftProducts ?? []).filter(
      (p): p is Product => typeof p === 'object' && p !== null
    );
  }

  getProductsForSlot(bundle: Bundle, slotIdx: number): Product[] {
    return slotIdx < 2 ? this.getPaidProducts(bundle) : this.getGiftProducts(bundle);
  }

  isGiftSlot(slotIdx: number): boolean {
    return slotIdx === 2;
  }

  isGiftLocked(bundleId: string): boolean {
    const slots = this.selectedSlots.get(bundleId) ?? [null, null, null];
    return !(slots[0] && slots[1]);
  }

  getVariantForSlot(product: Product, slotIdx: number): Variant | undefined {
    const variants = product.variants ?? [];
    if (!variants.length) return undefined;
    if (slotIdx === 2) {
      return (
        variants.find((v) => v.count === 60) ??
        variants.find((v) => v.count < 120) ??
        variants[0]
      );
    }
    return (
      variants.find((v) => v.count === 120) ??
      variants.find((v) => v.count > 60) ??
      variants[0]
    );
  }

  getPackCount(product: Product, slotIdx: number): number {
    const v = this.getVariantForSlot(product, slotIdx);
    if (v?.count) return v.count;
    return slotIdx === 2 ? 60 : 120;
  }

  getVariantPrice(product: Product, slotIdx: number): number {
    return this.getVariantForSlot(product, slotIdx)?.price ?? 0;
  }

  isProductOutOfStock(product: Product, slotIdx: number): boolean {
    if (product.isActive === false) return true;
    const variant = this.getVariantForSlot(product, slotIdx);
    if (!variant) return false;
    return variant.stock !== -1 && variant.stock <= 0;
  }

  // ─── Localization & Formatting ────────────────────────────────────────────

  getPrimaryProductName(product: Product): string {
    const rec = product as unknown as Record<string, unknown>;
    const lang = this.languageService.currentLang;
    const nameObj =
      typeof product.name === 'object' && product.name !== null
        ? (product.name as { ar?: string; en?: string })
        : null;

    if (lang === 'en') {
      const en =
        product.translations?.en?.name ||
        (rec['nameEn'] as string | undefined) ||
        nameObj?.en;
      if (en && en.trim()) return en.trim();
    } else {
      const ar = (rec['nameAr'] as string | undefined) || nameObj?.ar;
      if (ar && ar.trim()) return ar.trim();
    }

    if (typeof product.name === 'string' && product.name.trim()) {
      return product.name.trim();
    }
    return nameObj?.ar || nameObj?.en || '';
  }

  getSecondaryProductName(product: Product): string {
    const rec = product as unknown as Record<string, unknown>;
    const lang = this.languageService.currentLang;
    const nameObj =
      typeof product.name === 'object' && product.name !== null
        ? (product.name as { ar?: string; en?: string })
        : null;
    const primary = this.getPrimaryProductName(product);

    let secondary = '';
    if (lang === 'ar') {
      secondary =
        product.translations?.en?.name ||
        (rec['nameEn'] as string | undefined) ||
        nameObj?.en ||
        '';
      if (!secondary && product.slug) {
        secondary = product.slug
          .split('-')
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
      }
    } else {
      secondary =
        (typeof product.name === 'string' ? product.name : '') ||
        (rec['nameAr'] as string | undefined) ||
        nameObj?.ar ||
        '';
    }

    if (!secondary || secondary.toLowerCase() === primary.toLowerCase()) {
      return '';
    }
    return secondary;
  }

  formatNumber(value: number): string {
    const locale = this.languageService.currentLang === 'en' ? 'en-EG' : 'ar-EG';
    try {
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
    } catch {
      return String(Math.round(value));
    }
  }

  // ─── Pricing Rules (derived from real API config) ─────────────────────────

  getBundlePrice(bundle: Bundle): number {
    return Number(bundle.bundlePrice ?? 0);
  }

  getCompareAtPrice(bundle: Bundle): number {
    const apiOriginal = Number(bundle.originalPrice ?? 0);
    if (apiOriginal > 0) return apiOriginal;

    const paid = this.getPaidProducts(bundle);
    const gift = this.getGiftProducts(bundle);
    const paidPrice = paid[0] ? this.getVariantPrice(paid[0], 0) : 0;
    const giftPrice = gift[0] ? this.getVariantPrice(gift[0], 2) : 0;
    const derived = paidPrice * 2 + giftPrice;
    return derived > 0 ? derived : this.getBundlePrice(bundle);
  }

  getSavingsAmount(bundle: Bundle): number {
    return Math.max(0, this.getCompareAtPrice(bundle) - this.getBundlePrice(bundle));
  }

  getSavingsPercent(bundle: Bundle): number {
    const compareAt = this.getCompareAtPrice(bundle);
    const savings = this.getSavingsAmount(bundle);
    if (compareAt > 0 && savings > 0) {
      return Math.round((savings / compareAt) * 100);
    }
    return Math.max(0, Math.round(Number(bundle.discountPercentage ?? 0)));
  }

  // ─── Product Colors (brand field or image-derived, fallback theme green) ──

  private warmProductColors(bundle: Bundle): void {
    const all = [...this.getPaidProducts(bundle), ...this.getGiftProducts(bundle)];
    for (const p of all) {
      const url = this.formatMediaUrl(p.image);
      const initial = getInitialProductColor(p, url);
      this.productColors.set(p._id, initial);

      if (!hasExplicitProductColor(p) && url && !this.colorExtracting.has(p._id)) {
        this.colorExtracting.add(p._id);
        extractDominantProductColor(url).then((pair) => {
          this.productColors.set(p._id, pair);
          this.cdr.markForCheck();
        });
      }
    }
  }

  getProductColor(product: Product): ProductColorPair {
    const cached = this.productColors.get(product._id);
    if (cached) return cached;
    return getInitialProductColor(product, this.formatMediaUrl(product.image));
  }

  // ─── Status & Accessibility Labels ────────────────────────────────────────

  getStatusMessage(bundleId: string): string {
    if (this.lockedHintBundleId === bundleId) {
      return this.languageService.instant('BUNDLE_BUILDER.STATUS_LOCKED_HINT');
    }
    const slots = this.selectedSlots.get(bundleId) ?? [null, null, null];
    const paidCount = (slots[0] ? 1 : 0) + (slots[1] ? 1 : 0);
    if (paidCount === 0) return this.languageService.instant('BUNDLE_BUILDER.STATUS_STEP_0');
    if (paidCount === 1) return this.languageService.instant('BUNDLE_BUILDER.STATUS_STEP_1');
    if (!slots[2]) return this.languageService.instant('BUNDLE_BUILDER.STATUS_STEP_2');
    return this.languageService.instant('BUNDLE_BUILDER.STATUS_READY');
  }

  getSlotAriaLabel(bundleId: string, slotIdx: number): string {
    const product = this.getSlotProduct(bundleId, slotIdx);
    if (product) {
      return this.languageService.instant('BUNDLE_BUILDER.CHANGE_ITEM_ARIA', {
        name: this.getPrimaryProductName(product),
      });
    }
    if (slotIdx === 2) {
      return this.isGiftLocked(bundleId)
        ? this.languageService.instant('BUNDLE_BUILDER.GIFT_LOCKED_ARIA')
        : this.languageService.instant('BUNDLE_BUILDER.CHOOSE_GIFT_ARIA');
    }
    return this.languageService.instant(
      slotIdx === 0 ? 'BUNDLE_BUILDER.CHOOSE_FIRST_ARIA' : 'BUNDLE_BUILDER.CHOOSE_SECOND_ARIA'
    );
  }

  getSlotEmptyTitle(bundleId: string, slotIdx: number): string {
    if (slotIdx === 0) return this.languageService.instant('BUNDLE_BUILDER.SLOT_FIRST');
    if (slotIdx === 1) return this.languageService.instant('BUNDLE_BUILDER.SLOT_SECOND');
    return this.isGiftLocked(bundleId)
      ? this.languageService.instant('BUNDLE_BUILDER.SLOT_GIFT_LOCKED')
      : this.languageService.instant('BUNDLE_BUILDER.SLOT_GIFT');
  }

  getSlotEmptySub(bundle: Bundle, slotIdx: number): string {
    const pool = this.getProductsForSlot(bundle, slotIdx);
    const count = pool[0] ? this.getPackCount(pool[0], slotIdx) : slotIdx === 2 ? 60 : 120;
    return this.languageService.instant(
      slotIdx === 2 ? 'BUNDLE_BUILDER.PACK_COUNT_FREE' : 'BUNDLE_BUILDER.PACK_COUNT',
      { count }
    );
  }

  getPickerTitle(bundleId: string): string {
    const slotIdx = this.getActiveSlotIdx(bundleId);
    if (slotIdx === 2) return this.languageService.instant('BUNDLE_BUILDER.PICKER_GIFT_TITLE');
    return this.languageService.instant(
      slotIdx === 0 ? 'BUNDLE_BUILDER.SLOT_FIRST' : 'BUNDLE_BUILDER.SLOT_SECOND'
    );
  }

  getPickerSubtitle(bundle: Bundle, bundleId: string): string {
    const slotIdx = this.getActiveSlotIdx(bundleId);
    const pool = this.getProductsForSlot(bundle, slotIdx);
    const count = pool[0] ? this.getPackCount(pool[0], slotIdx) : slotIdx === 2 ? 60 : 120;
    return this.languageService.instant(
      slotIdx === 2 ? 'BUNDLE_BUILDER.PICKER_GIFT_SUBTITLE' : 'BUNDLE_BUILDER.PICKER_PAID_SUBTITLE',
      { count }
    );
  }

  // ─── Slot Interactions ────────────────────────────────────────────────────

  onSlotClick(bundle: Bundle, slotIdx: number, event?: Event): void {
    const bundleId = bundle._id;
    if (slotIdx === 2 && this.isGiftLocked(bundleId)) {
      this.triggerLockedGiftFeedback(bundleId, event?.currentTarget as HTMLElement | undefined);
      return;
    }
    this.openModalForSlot(bundle, slotIdx, event?.currentTarget as HTMLElement | undefined);
  }

  private triggerLockedGiftFeedback(bundleId: string, el?: HTMLElement): void {
    this.lockedHintBundleId = bundleId;
    if (this.lockedHintTimer) clearTimeout(this.lockedHintTimer);
    this.lockedHintTimer = setTimeout(() => {
      if (this.lockedHintBundleId === bundleId) {
        this.lockedHintBundleId = null;
        this.cdr.markForCheck();
      }
    }, 2600);
    this.cdr.markForCheck();

    if (el && this.canAnimate()) {
      this.ensureGsap().then((gsap) => {
        if (!gsap) return;
        const tween = gsap.fromTo(
          el,
          { x: -7 },
          { x: 0, duration: 0.55, ease: 'elastic.out(1, 0.25)', clearProps: 'transform' }
        );
        this.trackTween(tween);
      });
    }
  }

  removeSlot(bundle: Bundle, slotIdx: number, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    const bundleId = bundle._id;
    const slots = [...(this.selectedSlots.get(bundleId) ?? [null, null, null])];
    const prevUnlocked = Boolean(slots[0] && slots[1]);

    slots[slotIdx] = null;
    if (!(slots[0] && slots[1])) {
      slots[2] = null;
    }

    this.selectedSlots.set(bundleId, slots);
    this.lockedHintBundleId = null;
    this.cdr.markForCheck();

    const nowUnlocked = Boolean(slots[0] && slots[1]);
    if (prevUnlocked && !nowUnlocked) {
      this.wasGiftUnlocked.set(bundleId, false);
      this.animateGiftRibbon(bundleId, false);
    }
    if (!this.allSlotsSelected(bundleId)) {
      this.wasCompleted.set(bundleId, false);
    }
  }

  // ─── Picker Dialog Control ────────────────────────────────────────────────

  openModalForSlot(bundle: Bundle, slotIdx: number, openerEl?: HTMLElement): void {
    const bundleId = bundle._id;
    if (this.closingModalTween) {
      this.closingModalTween.kill();
      this.activeTweens.delete(this.closingModalTween);
      this.closingModalTween = undefined;
    }
    if (this.pickerOverlay?.nativeElement) {
      this.pickerOverlay.nativeElement.style.pointerEvents = '';
    }
    if (this.isBrowser) {
      this.lastFocusedEl = openerEl ?? (document.activeElement as HTMLElement | null);
    }

    this.activeSlotIdx.set(bundleId, slotIdx);
    this.showModal.set(bundleId, true);
    this.activePickerBundleId = bundleId;
    this.pickerOpenChange.emit(true);

    if (this.isBrowser) {
      this.lockBodyScroll('picker');
    }

    this.cdr.markForCheck();

    // Background refresh to reconcile stock & price if stale (>15s)
    const lastSync = this.lastRefreshAt.get(bundleId) ?? 0;
    if (Date.now() - lastSync > 15000) {
      this.reconcileBundleFromServer(bundleId, true);
    }

    if (this.isBrowser) {
      requestAnimationFrame(() => {
        this.pickerCloseBtn?.nativeElement.focus();
        this.animateDialogOpen();
      });
    }
  }

  closeModalForSlot(bundleId: string, restoreFocus = true): void {
    const ovEl = this.pickerOverlay?.nativeElement;
    if (ovEl) {
      // Immediately prevent any further clicks on the closing backdrop/cards
      ovEl.style.pointerEvents = 'none';
    }

    // Unlock scroll immediately so layout settles before any FLIP measurement
    if (this.isBrowser) {
      this.unlockBodyScroll('picker');
    }

    const finishClose = () => {
      this.closingModalTween = undefined;
      this.showModal.set(bundleId, false);
      if (this.activePickerBundleId === bundleId) {
        this.activePickerBundleId = null;
      }
      this.pickerOpenChange.emit(false);

      if (this.isBrowser) {
        this.unlockBodyScroll('picker');
        if (restoreFocus && this.lastFocusedEl && typeof this.lastFocusedEl.focus === 'function') {
          this.lastFocusedEl.focus({ preventScroll: true });
        }
      }
      this.lastFocusedEl = null;
      this.cdr.markForCheck();
    };

    if (this.canAnimate() && this.gsapLib && ovEl && this.pickerPanel?.nativeElement) {
      const gsap = this.gsapLib;
      const pn = this.pickerPanel.nativeElement;
      const isMobile = this.isBrowser && window.innerWidth < 768;
      const tl = gsap.timeline({ onComplete: finishClose });
      this.closingModalTween = tl;
      if (isMobile) {
        tl.to(pn, { y: 40, opacity: 0, duration: 0.15, ease: 'power2.in' }, 0)
          .to(ovEl, { opacity: 0, duration: 0.15, ease: 'power2.in' }, 0);
      } else {
        tl.to(pn, { y: 26, opacity: 0, duration: 0.18, ease: 'power2.in' }, 0)
          .to(ovEl, { opacity: 0, duration: 0.2, ease: 'power2.in' }, 0);
      }
      this.trackTween(tl);
    } else {
      finishClose();
    }
  }

  isModalOpen(bundleId: string): boolean {
    return this.showModal.get(bundleId) ?? false;
  }

  getActiveSlotIdx(bundleId: string): number {
    return this.activeSlotIdx.get(bundleId) ?? 0;
  }

  onBackdropClick(bundleId: string, event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModalForSlot(bundleId);
    }
  }

  // ─── Builder Modal Control (Shop Page) ────────────────────────────────────

  closeBuilderModal(): void {
    if (this.isBrowser) {
      this.unlockBodyScroll('builder');
    }
    this.closeModal.emit();
  }

  onOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeBuilderModal();
    }
  }

  // ─── Product Selection + FLIP Fly Animation ───────────────────────────────

  selectProductForSlot(bundle: Bundle, product: Product, event: MouseEvent): void {
    const bundleId = bundle._id;
    const slotIdx = this.activeSlotIdx.get(bundleId) ?? 0;
    if (this.isProductOutOfStock(product, slotIdx)) return;

    const btnEl = event.currentTarget as HTMLElement | null;
    const imgEl = btnEl?.querySelector<HTMLImageElement>('img');
    // Capture the from-rect before we close the modal and the DOM changes.
    const fromRect = imgEl ? imgEl.getBoundingClientRect() : null;

    const prevUnlocked = !this.isGiftLocked(bundleId);
    const prevDone = this.allSlotsSelected(bundleId);

    const slots = [...(this.selectedSlots.get(bundleId) ?? [null, null, null])];
    slots[slotIdx] = product;
    if (!(slots[0] && slots[1])) {
      slots[2] = null;
    }
    this.selectedSlots.set(bundleId, slots);
    this.lockedHintBundleId = null;
    this.cdr.detectChanges();

    this.closeModalForSlot(bundleId, true);

    const nowUnlocked = !this.isGiftLocked(bundleId);
    const nowDone = this.allSlotsSelected(bundleId);

    if (this.isBrowser) {
      // Double RAF: first frame lets Angular finish CD + scroll-lock removal;
      // second frame guarantees the slot image has painted so getBoundingClientRect
      // is accurate. This prevents the FLIP clone from jumping on slow/mid-range
      // devices.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (fromRect && fromRect.width > 0) {
            this.animateBottleFlip(bundleId, slotIdx, product, fromRect);
          }
          if (!prevUnlocked && nowUnlocked) {
            this.wasGiftUnlocked.set(bundleId, true);
            this.animateGiftRibbon(bundleId, true);
          }
          if (!prevDone && nowDone) {
            this.wasCompleted.set(bundleId, true);
            this.animateCompletionCelebration(bundleId);
          }
        });
      });
    }
  }

  getSlotProduct(bundleId: string, slotIdx: number): Product | null {
    return (this.selectedSlots.get(bundleId) ?? [null, null, null])[slotIdx] ?? null;
  }

  allSlotsSelected(bundleId: string): boolean {
    const slots = this.selectedSlots.get(bundleId) ?? [];
    return slots.length === 3 && slots.every((s) => s !== null);
  }

  // ─── Mid-Selection Reconciliation & Cart Action ───────────────────────────

  private reconcileBundleFromServer(bundleId: string, silentPriceNotice = false): Promise<Bundle | null> {
    return new Promise((resolve) => {
      this.bundleService
        .getBundleById(bundleId)
        .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
        .subscribe((freshRaw) => {
          if (!freshRaw) {
            resolve(this.bundles.find((b) => b._id === bundleId) ?? null);
            return;
          }

          this.lastRefreshAt.set(bundleId, Date.now());
          const fresh = this.hydrateBundleProducts(freshRaw);
          const old = this.bundles.find((b) => b._id === bundleId);

          if (old && (old.bundlePrice !== fresh.bundlePrice || old.originalPrice !== fresh.originalPrice)) {
            if (!silentPriceNotice) {
              const currency = this.languageService.instant('COMMON.CURRENCY');
              this.toastService.info(
                this.languageService.instant('BUNDLE_BUILDER.RECONCILE_PRICE', {
                  price: this.formatNumber(fresh.bundlePrice),
                  currency,
                })
              );
            }
          }

          this.bundles = this.bundles.map((b) => (b._id === bundleId ? fresh : b));
          this.warmProductColors(fresh);

          const slots = [...(this.selectedSlots.get(bundleId) ?? [null, null, null])];
          let invalidated = false;

          for (let i = 0; i < 3; i++) {
            const chosen = slots[i];
            if (!chosen) continue;
            const pool = this.getProductsForSlot(fresh, i);
            const match = pool.find((p) => p._id === chosen._id);
            if (!match || this.isProductOutOfStock(match, i)) {
              slots[i] = null;
              invalidated = true;
            } else {
              slots[i] = match;
            }
          }

          if (!(slots[0] && slots[1])) {
            if (slots[2]) invalidated = true;
            slots[2] = null;
          }

          this.selectedSlots.set(bundleId, slots);
          if (invalidated) {
            this.wasGiftUnlocked.set(bundleId, Boolean(slots[0] && slots[1]));
            this.wasCompleted.set(bundleId, this.allSlotsSelected(bundleId));
            this.toastService.warning(this.languageService.instant('BUNDLE_BUILDER.RECONCILE_STOCK'));
            this.cdr.markForCheck();
            resolve(null);
            return;
          }

          this.cdr.markForCheck();
          resolve(fresh);
        });
    });
  }

  async addBundleToCart(bundle: Bundle, event?: Event): Promise<void> {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const bundleId = bundle._id;
    if (!this.allSlotsSelected(bundleId) || this.isAdding.get(bundleId)) return;

    this.isAdding.set(bundleId, true);
    this.cdr.markForCheck();

    try {
      const reconciled = await this.reconcileBundleFromServer(bundleId, false);
      if (!reconciled || !this.allSlotsSelected(bundleId)) {
        this.isAdding.set(bundleId, false);
        this.cdr.markForCheck();
        return;
      }

      const slots = this.selectedSlots.get(bundleId) ?? [null, null, null];
      const paidProds = [slots[0], slots[1]].filter((p): p is Product => p !== null);
      const giftProd = slots[2];
      if (paidProds.length !== 2 || !giftProd) {
        this.isAdding.set(bundleId, false);
        this.cdr.markForCheck();
        return;
      }

      this.cartService.addBundleToCart(reconciled, paidProds, giftProd, 1);
      this.addedSuccess.set(bundleId, true);
      this.cartDrawer.open();
      this.toastService.success(this.languageService.instant('BUNDLE_BUILDER.CTA_ADDED'));

      setTimeout(() => {
        this.isAdding.set(bundleId, false);
        this.addedSuccess.set(bundleId, false);
        if (this.modalBundle) {
          this.closeBuilderModal();
        }
        this.cdr.markForCheck();
      }, 1300);
    } catch {
      this.isAdding.set(bundleId, false);
      this.toastService.error(this.languageService.instant('BUNDLE_BUILDER.ADD_ERROR'));
    }

    this.cdr.markForCheck();
  }

  isAddingBundle(bundleId: string): boolean {
    return this.isAdding.get(bundleId) ?? false;
  }

  isAddedSuccess(bundleId: string): boolean {
    return this.addedSuccess.get(bundleId) ?? false;
  }

  // ─── Template Media & TrackBy Helpers ─────────────────────────────────────

  formatMediaUrl(url?: string): string {
    if (!url || this.failedImageUrls.has(url)) return PLACEHOLDER_BOTTLE_SVG;
    const raw = url.trim();
    if (!raw) return PLACEHOLDER_BOTTLE_SVG;
    if (
      raw.startsWith('http://') ||
      raw.startsWith('https://') ||
      raw.startsWith('blob:') ||
      raw.startsWith('data:') ||
      raw.startsWith('assets/')
    ) {
      return raw;
    }
    if (raw.startsWith('/uploads')) return `${environment.mediaBaseUrl}${raw}`;
    if (raw.startsWith('uploads')) return `${environment.mediaBaseUrl}/${raw}`;
    return raw;
  }

  onProductImgError(url?: string): void {
    if (url) {
      this.failedImageUrls.add(url);
      this.cdr.markForCheck();
    }
  }

  trackById(_: number, item: Bundle): string {
    return item._id;
  }

  trackByProductId(_: number, p: Product): string {
    return p._id;
  }

  // ─── GSAP Motion Engine (Lazy-loaded, Reduced-Motion & Visibility-Safe) ──

  private prefersReducedMotion(): boolean {
    if (!this.isBrowser || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private canAnimate(): boolean {
    return this.isBrowser && !this.prefersReducedMotion();
  }

  private ensureGsap(): Promise<GsapModule | null> {
    if (!this.canAnimate()) return Promise.resolve(null);
    if (this.gsapLib) return Promise.resolve(this.gsapLib);
    if (!this.gsapLoadingPromise) {
      this.gsapLoadingPromise = import('gsap')
        .then((mod) => {
          this.gsapLib = mod.gsap;
          return this.gsapLib;
        })
        .catch(() => null);
    }
    return this.gsapLoadingPromise;
  }

  private trackTween(t: gsap.core.Tween | gsap.core.Timeline): void {
    this.activeTweens.add(t);
    const prevOnComplete = t.eventCallback('onComplete');
    t.eventCallback('onComplete', (...args: unknown[]) => {
      this.activeTweens.delete(t);
      if (typeof prevOnComplete === 'function') {
        prevOnComplete.apply(t, args);
      }
    });
  }

  private handleVisibilityChange(): void {
    if (!this.gsapLib) return;
    if (document.hidden) {
      this.activeTweens.forEach((t) => t.pause());
    } else {
      this.activeTweens.forEach((t) => t.resume());
    }
  }

  private cleanupAnimations(): void {
    this.activeTweens.forEach((t) => t.kill());
    this.activeTweens.clear();
    this.ephemeralNodes.forEach((el) => el.remove());
    this.ephemeralNodes.clear();
  }

  private setupIntersectionObserver(): void {
    if (!this.isBrowser || this.entrancePlayed) return;
    const host = this.sectionRoot?.nativeElement;
    if (!host) return;

    if (typeof IntersectionObserver === 'undefined') {
      this.ensureGsap().then(() => this.playEntrance());
      return;
    }

    this.intersectionObs?.disconnect();
    this.intersectionObs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        this.intersectionObs?.disconnect();
        this.ensureGsap().then(() => this.playEntrance());
      },
      { rootMargin: '120px 0px', threshold: 0.12 }
    );
    this.intersectionObs.observe(host);
  }

  private playEntrance(): void {
    if (this.entrancePlayed || !this.canAnimate() || !this.gsapLib) return;
    const root = this.sectionRoot?.nativeElement;
    if (!root) return;

    this.entrancePlayed = true;
    const gsap = this.gsapLib;

    this.ngZone.runOutsideAngular(() => {
      const tops = Array.from(root.querySelectorAll<HTMLElement>('.bc-top'));
      const stickers = Array.from(root.querySelectorAll<HTMLElement>('.bc-stk'));
      const statuses = Array.from(root.querySelectorAll<HTMLElement>('.bc-st, .bc-pg'));
      const slots = Array.from(root.querySelectorAll<HTMLElement>('.bc-slot-wrap'));
      const ops = Array.from(root.querySelectorAll<HTMLElement>('.bc-op'));
      const bars = Array.from(root.querySelectorAll<HTMLElement>('.bc-bar'));

      const allTargets = [...tops, ...stickers, ...statuses, ...slots, ...ops, ...bars];
      allTargets.forEach((el) => (el.style.willChange = 'transform, opacity'));

      const tl = gsap.timeline({
        defaults: { ease: 'power3.out' },
        onComplete: () => {
          allTargets.forEach((el) => (el.style.willChange = ''));
        },
      });

      if (tops.length) tl.fromTo(tops, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.65 }, 0);
      if (stickers.length) tl.fromTo(stickers, { scale: 0, rotation: -36, opacity: 0 }, { scale: 1, rotation: -10, opacity: 1, duration: 0.65, ease: 'back.out(2)' }, 0.12);
      if (statuses.length) tl.fromTo(statuses, { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0.3);
      if (slots.length) tl.fromTo(slots, { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.1, ease: 'expo.out' }, 0.34);
      if (ops.length) tl.fromTo(ops, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, stagger: 0.1 }, 0.56);
      if (bars.length) tl.fromTo(bars, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6 }, 0.68);

      this.trackTween(tl);
    });
  }

  private animateDialogOpen(): void {
    if (!this.canAnimate()) return;
    this.ensureGsap().then((gsap) => {
      if (!gsap) return;
      const ov = this.pickerOverlay?.nativeElement;
      const pn = this.pickerPanel?.nativeElement;
      if (!ov || !pn) return;

      const cards = pn.querySelectorAll<HTMLElement>('.bc-pc');
      const isMobile = this.isBrowser && window.innerWidth < 768;
      pn.style.willChange = 'transform, opacity';

      this.ngZone.runOutsideAngular(() => {
        const tl = gsap.timeline({
          onComplete: () => {
            pn.style.willChange = '';
          },
        });

        // On mobile use a faster, simpler slide-up (bottom-sheet feel) with
        // less stagger so the grid appears nearly instantly.
        if (isMobile) {
          tl.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: 'power2.out' }, 0)
            .fromTo(pn, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'expo.out' }, 0);
          if (cards.length) {
            tl.fromTo(cards, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.28, stagger: 0.03, ease: 'power2.out' }, 0.08);
          }
        } else {
          tl.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out' }, 0)
            .fromTo(pn, { y: 42, scale: 0.97, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.45, ease: 'expo.out' }, 0);
          if (cards.length) {
            tl.fromTo(cards, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, stagger: 0.055, ease: 'power3.out' }, 0.1);
          }
        }
        this.trackTween(tl);
      });
    });
  }

  private animateBottleFlip(bundleId: string, slotIdx: number, product: Product, fromRect: DOMRect): void {
    if (!this.canAnimate()) return;

    // On very low-end devices (≤2 cores) skip the FLIP entirely — the pop
    // animation still plays which feels responsive without the GPU pressure.
    const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 4) : 4;
    const isMobile = this.isBrowser && window.innerWidth < 768;
    const isSlowDevice = cores <= 2;
    if (isMobile && isSlowDevice) {
      // Still do the pop on the destination image so the slot feels alive.
      this.ensureGsap().then((gsap) => {
        if (!gsap) return;
        const root = this.sectionRoot?.nativeElement;
        const slotEl = root?.querySelector<HTMLElement>(`[data-bundle-slot="${bundleId}-${slotIdx}"]`);
        const targetImg = slotEl?.querySelector<HTMLImageElement>('.bc-bt');
        if (!targetImg) return;
        this.ngZone.runOutsideAngular(() => {
          targetImg.style.willChange = 'transform';
          const pop = gsap.fromTo(
            targetImg,
            { scale: 0.88 },
            { scale: 1, duration: 0.32, ease: 'back.out(2)', clearProps: 'transform,willChange' }
          );
          this.trackTween(pop);
        });
      });
      return;
    }

    this.ensureGsap().then((gsap) => {
      if (!gsap) return;
      const root = this.sectionRoot?.nativeElement;
      const slotEl = root?.querySelector<HTMLElement>(`[data-bundle-slot="${bundleId}-${slotIdx}"]`);
      const targetImg = slotEl?.querySelector<HTMLImageElement>('.bc-bt');
      if (!targetImg) return;

      const toRect = targetImg.getBoundingClientRect();
      if (toRect.width <= 0 || toRect.height <= 0) return;

      // Clear any previous leftover fly clone before launching a new one
      this.ephemeralNodes.forEach((node) => {
        if (node.classList.contains('bc-fly-clone')) {
          node.remove();
          this.ephemeralNodes.delete(node);
        }
      });

      targetImg.style.opacity = '0';

      const clone = document.createElement('img');
      clone.src = this.formatMediaUrl(product.image);
      clone.alt = '';
      clone.className = 'bc-fly-clone';
      clone.style.position = 'fixed';
      clone.style.zIndex = '10500';
      clone.style.pointerEvents = 'none';
      clone.style.objectFit = 'contain';
      clone.style.left = `${toRect.left}px`;
      clone.style.top = `${toRect.top}px`;
      clone.style.width = `${toRect.width}px`;
      clone.style.height = `${toRect.height}px`;
      clone.style.willChange = 'transform';
      clone.style.filter = 'drop-shadow(0 14px 18px rgba(0,25,5,.35))';
      document.body.appendChild(clone);
      this.ephemeralNodes.add(clone);

      // Shorter fly duration on mobile so it feels snappier (< 768 px wide).
      const flyDuration = isMobile ? 0.28 : 0.42;

      this.ngZone.runOutsideAngular(() => {
        const cleanupClone = () => {
          clone.remove();
          this.ephemeralNodes.delete(clone);
          targetImg.style.opacity = '1';
        };

        const failsafe = setTimeout(cleanupClone, 550);

        gsap.set(clone, { transformOrigin: '0 0' });
        const tween = gsap.fromTo(
          clone,
          {
            x: fromRect.left - toRect.left,
            y: fromRect.top - toRect.top,
            scale: fromRect.width / toRect.width,
          },
          {
            x: 0,
            y: 0,
            scale: 1,
            duration: flyDuration,
            ease: 'power3.out',
            onComplete: () => {
              clearTimeout(failsafe);
              cleanupClone();
              targetImg.style.willChange = 'transform';
              const pop = gsap.fromTo(
                targetImg,
                { scale: 0.92 },
                {
                  scale: 1,
                  duration: 0.35,
                  ease: 'back.out(2)',
                  clearProps: 'transform,willChange',
                }
              );
              this.trackTween(pop);
            },
          }
        );
        this.trackTween(tween);
      });
    });
  }

  private animateGiftRibbon(bundleId: string, open: boolean): void {
    const root = this.sectionRoot?.nativeElement;
    const slotWrap = root?.querySelector<HTMLElement>(`[data-bundle-slot="${bundleId}-2"]`);
    if (!slotWrap) return;

    const slotBtn = slotWrap.querySelector<HTMLElement>('.bc-slot');
    const v = slotWrap.querySelector<HTMLElement>('.bc-rib-v');
    const hz = slotWrap.querySelector<HTMLElement>('.bc-rib-hz');
    const bow = slotWrap.querySelector<HTMLElement>('.bc-bow');
    if (!slotBtn || !v || !hz || !bow) return;

    if (!this.canAnimate()) {
      slotBtn.classList.toggle('is-ribbon-hidden', open);
      return;
    }

    this.ensureGsap().then((gsap) => {
      if (!gsap) {
        slotBtn.classList.toggle('is-ribbon-hidden', open);
        return;
      }

      this.ngZone.runOutsideAngular(() => {
        if (open) {
          const tl = gsap.timeline({
            onComplete: () => {
              slotBtn.classList.add('is-ribbon-hidden');
            },
          });
          tl.to(bow, { y: -56, rotation: -24, opacity: 0, duration: 0.6, ease: 'back.in(1.6)' }, 0)
            .to(hz, { scaleX: 0, duration: 0.45, ease: 'power2.in' }, 0.1)
            .to(v, { scaleY: 0, duration: 0.5, ease: 'power2.in' }, 0.18)
            .fromTo(slotWrap, { scale: 1 }, { scale: 1.05, duration: 0.2, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 0.65);
          this.trackTween(tl);
        } else {
          slotBtn.classList.remove('is-ribbon-hidden');
          gsap.set([v, hz, bow], { clearProps: 'all' });
        }
      });
    });
  }

  private animateCompletionCelebration(bundleId: string): void {
    if (!this.canAnimate()) return;
    this.ensureGsap().then((gsap) => {
      if (!gsap) return;
      const root = this.sectionRoot?.nativeElement;
      const cta = root?.querySelector<HTMLElement>(`#bundle-add-cart-${bundleId}`);
      if (!cta) return;

      const rect = cta.getBoundingClientRect();
      const colors = ['#f26a1b', '#6bd62c', '#ffc933', '#3f6df0', '#e03a3a'];

      this.ngZone.runOutsideAngular(() => {
        const pop = gsap.fromTo(cta, { scale: 0.94 }, { scale: 1, duration: 0.65, ease: 'elastic.out(1, 0.4)', clearProps: 'transform' });
        this.trackTween(pop);

        for (let i = 0; i < 20; i++) {
          const piece = document.createElement('i');
          piece.style.position = 'fixed';
          piece.style.zIndex = '10600';
          piece.style.width = '8px';
          piece.style.height = '13px';
          piece.style.borderRadius = '2px';
          piece.style.pointerEvents = 'none';
          piece.style.background = colors[i % colors.length];
          piece.style.left = `${rect.left + rect.width / 2}px`;
          piece.style.top = `${rect.top + rect.height / 2}px`;
          piece.style.willChange = 'transform, opacity';
          document.body.appendChild(piece);
          this.ephemeralNodes.add(piece);

          const dx = (Math.random() - 0.5) * 340;
          const dy = -50 - Math.random() * 140;
          const rot = (Math.random() - 0.5) * 760;
          const dur = 0.85 + Math.random() * 0.6;

          const cfTween = gsap.to(piece, {
            x: dx,
            y: dy,
            rotation: rot,
            opacity: 0,
            duration: dur,
            ease: 'power3.out',
            onComplete: () => {
              piece.remove();
              this.ephemeralNodes.delete(piece);
            },
          });
          this.trackTween(cfTween);
        }
      });
    });
  }

  // ─── Scroll Lock (Zero Layout Shift) ──────────────────────────────────────

  private lockBodyScroll(source: 'picker' | 'builder'): void {
    if (!this.isBrowser) return;
    const alreadyLocked = this.scrollLockedByPicker || this.scrollLockedByBuilder;
    if (source === 'picker') this.scrollLockedByPicker = true;
    if (source === 'builder') this.scrollLockedByBuilder = true;
    if (alreadyLocked) return;

    this.prevBodyOverflow = document.body.style.overflow;
    this.prevHtmlOverflow = document.documentElement.style.overflow;
    this.prevBodyPaddingInlineEnd = document.body.style.paddingInlineEnd;

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.body.style.paddingInlineEnd = `${scrollbarWidth}px`;
    }
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  }

  private unlockBodyScroll(source: 'picker' | 'builder' | 'all'): void {
    if (!this.isBrowser) return;
    if (source === 'picker') this.scrollLockedByPicker = false;
    if (source === 'builder') this.scrollLockedByBuilder = false;
    if (source === 'all') {
      this.scrollLockedByPicker = false;
      this.scrollLockedByBuilder = false;
    }

    if (!this.scrollLockedByPicker && !this.scrollLockedByBuilder) {
      document.body.style.overflow = this.prevBodyOverflow;
      document.documentElement.style.overflow = this.prevHtmlOverflow;
      document.body.style.paddingInlineEnd = this.prevBodyPaddingInlineEnd;
    }
  }
}
