import { TranslateService } from '@ngx-translate/core';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, HostListener, inject, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductService } from '../../../core/services/product.service';
import { CartService } from '../../../core/services/cart.service';
import { CartDrawerService } from '../../../core/services/cart-drawer.service';
import { ToastService } from '../../../core/services/toast.service';
import { SettingsService } from '../../../core/services/settings.service';
import { Product, Variant } from '../../../core/models/product.model';
import { localizeArray, localizeField } from '../../../core/utils/localize.util';
import { LanguageCode } from '../../../core/services/language.service';

export interface HealthPill {
  label: string;
  emoji: string;
  colorClass: string;
}

export interface DynamicProductFeature {
  id: string;
  title: string;
  iconUrl?: string;
  iconType: 'leaf' | 'shield' | 'check' | 'truck' | 'star' | 'default';
  hasImgError?: boolean;
}

@Component({
  selector: 'app-product-detail',
  templateUrl: './product-detail.component.html',
  styleUrls: ['./product-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDetailComponent implements OnInit, OnDestroy {
  private readonly destroyRef = inject(DestroyRef);

  product: Product | null = null;
  product$!: Observable<Product | null>;
  isLoading = true;
  isNotFound = false;

  selectedVariant: Variant | null = null;
  quantity = 1;
  selectedImage: string | null = null;
  isDescriptionOpen = false;
  isAdding = false;

  // ─── Image Zoom & Lightbox State ──────────────────────────────────────────
  isHoverZoomed = false;
  zoomOrigin = '50% 50%';
  isLightboxOpen = false;
  lightboxZoom = 1;

  /** Other products to suggest — populated after main product loads */
  suggestedProducts: Product[] = [];

  /** Free shipping threshold loaded from backend settings (default 500 until loaded) */
  freeShippingThreshold = 500;
  /** Whether free shipping feature is enabled at all */
  isFreeShippingEnabled = true;

  private cachedFeaturesKey = '';
  private cachedFeatures: DynamicProductFeature[] = [];

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly productService: ProductService,
    private readonly cartService: CartService,
    private readonly cartDrawerService: CartDrawerService,
    private readonly toastService: ToastService,
    private readonly settingsService: SettingsService,
    private readonly cdr: ChangeDetectorRef,
    public readonly translate: TranslateService
  ) {}

  getBadgeTitle(badge: any): string {
    if (!badge || !badge.title) return '';
    const lang = this.translate?.currentLang || 'ar';
    return (lang === 'en' && badge.title.en) ? badge.title.en : (badge.title.ar || badge.title.en || '');
  }

  getEffectiveShippingThreshold(product?: Product | null): number {
    if (product && typeof product.freeShippingThreshold === 'number' && product.freeShippingThreshold > 0) {
      return product.freeShippingThreshold;
    }
    if (product && typeof (product as any).freeShippingMinAmount === 'number' && (product as any).freeShippingMinAmount > 0) {
      return (product as any).freeShippingMinAmount;
    }
    return this.freeShippingThreshold || 500;
  }

  getProductFeatures(product?: Product | null): DynamicProductFeature[] {
    if (!product) return [];
    const currentLang = this.translate?.currentLang || 'ar';
    const cacheKey = `${product._id}_${currentLang}`;
    if (this.cachedFeaturesKey === cacheKey && this.cachedFeatures.length > 0) {
      return this.cachedFeatures;
    }

    const items: DynamicProductFeature[] = [];
    const rawList = (product.features && product.features.length)
      ? product.features
      : ((product.badges && product.badges.length)
          ? product.badges
          : ((product.tags && product.tags.length) ? product.tags : []));

    if (rawList && rawList.length > 0) {
      rawList.forEach((raw: any, index: number) => {
        let title = '';
        let iconUrl = '';

        if (typeof raw === 'string') {
          title = raw.trim();
        } else if (raw && typeof raw === 'object') {
          title = this.extractLocalizedTitle(raw.title || raw.name || '');
          iconUrl = raw.iconUrl || raw.icon || '';
        }

        if (title) {
          items.push({
            id: `feat-${index}-${title}`,
            title,
            iconUrl: iconUrl || undefined,
            iconType: this.detectIconType(title),
            hasImgError: false,
          });
        }
      });
    }

    if (items.length === 0) {
      items.push({
        id: 'feat-natural',
        title: this.translate.instant('MARQUEE.NATURAL') || (currentLang === 'ar' ? 'مكونات طبيعية 100%' : '100% Natural Ingredients'),
        iconType: 'leaf',
        hasImgError: false,
      });
      items.push({
        id: 'feat-halal',
        title: this.translate.instant('MARQUEE.HALAL') || (currentLang === 'ar' ? 'حلال ومعتمد' : 'Halal Certified'),
        iconType: 'shield',
        hasImgError: false,
      });
    }

    this.cachedFeaturesKey = cacheKey;
    this.cachedFeatures = items;
    return items;
  }

  private extractLocalizedTitle(titleObj: any): string {
    if (!titleObj) return '';
    if (typeof titleObj === 'string') return titleObj;
    const lang = this.translate?.currentLang || 'ar';
    if (lang === 'en' && titleObj.en) return titleObj.en;
    return titleObj.ar || titleObj.en || '';
  }

  private detectIconType(title: string): 'leaf' | 'shield' | 'check' | 'truck' | 'star' | 'default' {
    const t = (title || '').toLowerCase();
    if (t.includes('طبيعي') || t.includes('natural') || t.includes('نباتي') || t.includes('organic') || t.includes('plant')) {
      return 'leaf';
    }
    if (t.includes('حلال') || t.includes('halal') || t.includes('أمان') || t.includes('safe') || t.includes('معتمد') || t.includes('certified')) {
      return 'shield';
    }
    if (t.includes('شحن') || t.includes('shipping') || t.includes('توصيل') || t.includes('delivery')) {
      return 'truck';
    }
    if (t.includes('سكر') || t.includes('sugar') || t.includes('جودة') || t.includes('quality') || t.includes('صحي') || t.includes('pure')) {
      return 'check';
    }
    return 'shield';
  }

  onFeatureImgError(feature: DynamicProductFeature): void {
    feature.hasImgError = true;
    this.cdr.markForCheck();
  }

  ngOnInit(): void {
    // Reactively fetch product whenever route slug param changes (handles direct reload + in-app routing)
    this.product$ = this.route.paramMap.pipe(
      map(params => params.get('slug') || this.route.snapshot.paramMap.get('slug') || ''),
      switchMap((slug) => {
        const cleanSlug = (slug || '').trim();
        if (!cleanSlug) {
          this.isLoading = false;
          this.isNotFound = true;
          this.product = null;
          this.cdr.markForCheck();
          return of(null);
        }

        this.isLoading = true;
        this.isNotFound = false;
        this.selectedImage = null; // reset thumbnail selection
        this.cdr.markForCheck();

        return this.productService.getProductBySlug(cleanSlug).pipe(
          tap((prod) => {
            this.isLoading = false;
            this.isNotFound = !prod;
            this.product = prod || null;

            if (prod && prod.variants?.length) {
              this.selectedVariant = prod.variants[0];
              this.quantity = 1;
            } else if (prod) {
              // Safe fallback for products with price at root
              this.selectedVariant = {
                count: 60,
                price: (prod as any).price || 0,
                originalPrice: (prod as any).originalPrice || null,
                discountPercentage: (prod as any).discountPercentage || 0,
                stock: (prod as any).stock ?? -1,
              };
              this.quantity = 1;
            } else {
              this.selectedVariant = null;
            }

            if (prod) {
              this.selectedImage = prod.image || (prod.images && prod.images[0]) || null;
            }

            // Load suggested products (all except current)
            this.loadSuggestions(prod?._id);
            this.cdr.markForCheck();
          }),
          catchError((err) => {
            console.warn('Product not found or failed to load:', err);
            this.isLoading = false;
            this.isNotFound = true;
            this.product = null;
            this.cdr.markForCheck();
            return of(null);
          })
        );
      })
    );

    // Subscribe to update component state synchronously as well
    this.product$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe();

    // Load free-shipping threshold from backend settings
    this.settingsService.getShippingSettings()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (settings) => {
          this.freeShippingThreshold = settings?.freeShippingThreshold ?? 500;
          this.isFreeShippingEnabled = settings?.isFreeShippingEnabled !== false;
          this.cdr.markForCheck();
        },
      });
  }

  /** Fetch all products, exclude the current one, take up to 4 as suggestions */
  private loadSuggestions(currentId?: string): void {
    this.productService.getProducts().pipe(
      catchError(() => of([])),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((products) => {
      this.suggestedProducts = (products || [])
        .filter(p => p && p._id !== currentId && p.isActive !== false)
        .slice(0, 4);
      this.cdr.markForCheck();
    });
  }

  toggleDescription(): void {
    this.isDescriptionOpen = !this.isDescriptionOpen;
    this.cdr.markForCheck();
  }

  selectVariant(variant: Variant): void {
    this.selectedVariant = variant;
    this.quantity = 1;
    this.cdr.markForCheck();
  }

  selectImage(imgUrl: string): void {
    this.selectedImage = imgUrl;
    this.cdr.markForCheck();
  }

  getImageUrl(product?: Product | null): string {
    if (!product) return 'assets/images/hero-fallback.webp';
    return this.selectedImage || product.image || (product.images && product.images[0]) || 'assets/images/hero-fallback.webp';
  }

  /** Generate clean thumbnails array with ONLY unique images (never force duplicate) */
  getThumbnails(product?: Product | null): string[] {
    if (!product) return [];
    const list: string[] = [];
    if (product.image) list.push(product.image);
    if (Array.isArray(product.images) && product.images.length) {
      product.images.forEach(img => {
        if (img && !list.includes(img)) list.push(img);
      });
    }
    return list;
  }

  /** Generate colorful category & health pills matching the 360 Nutrition style */
  getPills(product?: Product | null): HealthPill[] {
    if (!product) return [];
    const pills: HealthPill[] = [];
    const catName = this.getCategoryName(product).toLowerCase();

    if (catName.includes('مناعة') || catName.includes('immun')) {
      pills.push({ label: this.translate.instant('PRODUCT.PILL_IMMUNITY'), emoji: '', colorClass: 'pill--blue' });
      pills.push({ label: this.translate.instant('PRODUCT.PILL_DAILY_CARE'), emoji: '', colorClass: 'pill--green' });
    } else if (catName.includes('أطفال') || catName.includes('kid')) {
      pills.push({ label: this.translate.instant('PRODUCT.PILL_KIDS_GROWTH'), emoji: '', colorClass: 'pill--orange' });
      pills.push({ label: this.translate.instant('PRODUCT.PILL_DAILY_CARE'), emoji: '', colorClass: 'pill--green' });
    } else if (catName.includes('نوم') || catName.includes('sleep')) {
      pills.push({ label: this.translate.instant('PRODUCT.PILL_DEEP_SLEEP'), emoji: '', colorClass: 'pill--purple' });
      pills.push({ label: this.translate.instant('PRODUCT.PILL_NERVOUS_SYSTEM'), emoji: '', colorClass: 'pill--pink' });
    } else {
      pills.push({ label: this.translate.instant('PRODUCT.PILL_DAILY_CARE'), emoji: '', colorClass: 'pill--green' });
      pills.push({ label: this.translate.instant('PRODUCT.PILL_IMMUNITY_SUPPORT'), emoji: '', colorClass: 'pill--blue' });
    }

    pills.push({ label: this.translate.instant('PRODUCT.PILL_NATURAL_100'), emoji: '', colorClass: 'pill--teal' });
    return pills;
  }

  getLocalizedBenefits(product?: Product | null): string[] {
    const lang = (this.translate?.currentLang || 'ar') as LanguageCode;
    return localizeArray(product, 'benefits', lang);
  }

  /** Headline for description banner */
  getHeadline(product?: Product | null): string {
    if (!product) return this.translate.instant('PRODUCT.HEADLINE_DEFAULT');
    const name = product.name?.toLowerCase() || '';
    if (name.includes('d3') || name.includes('sun') || name.includes('شمس')) {
      return this.translate.instant('PRODUCT.HEADLINE_SUNSHINE');
    }
    if (name.includes('iron') || name.includes('حديد')) {
      return this.translate.instant('PRODUCT.HEADLINE_STRENGTH');
    }
    if (name.includes('vision') || name.includes('عين')) {
      return this.translate.instant('PRODUCT.HEADLINE_VISION');
    }
    if (name.includes('sleep') || name.includes('نوم')) {
      return this.translate.instant('PRODUCT.HEADLINE_SLEEP');
    }
    return this.translate.instant('PRODUCT.HEADLINE_DEFAULT');
  }

  getCategoryName(product?: Product | null): string {
    if (!product?.category) return this.translate.instant('PRODUCT.DEFAULT_CATEGORY');
    const lang = (this.translate?.currentLang || 'ar') as LanguageCode;
    if (typeof product.category === 'object') {
      return localizeField(product.category, 'name', lang, this.translate.instant('PRODUCT.DEFAULT_CATEGORY'));
    }
    const cat = String(product.category).toLowerCase();
    if (cat.includes('immunity')) return this.translate.instant('PRODUCT.PILL_IMMUNITY');
    if (cat.includes('kids')) return this.translate.instant('PRODUCT.CAT_KIDS');
    if (cat.includes('energy')) return this.translate.instant('PRODUCT.CAT_ENERGY');
    if (cat.includes('sleep')) return this.translate.instant('PRODUCT.CAT_SLEEP');
    return String(product.category) || this.translate.instant('PRODUCT.DEFAULT_CATEGORY');
  }

  /** Max purchasable qty: -1 = unlimited, otherwise capped at variant stock */
  get maxStock(): number {
    if (!this.selectedVariant || this.selectedVariant.stock === -1) return 999;
    return Math.max(0, this.selectedVariant.stock);
  }

  /** True when selected variant is completely out of stock */
  get isOutOfStock(): boolean {
    if (!this.selectedVariant) return false;
    return this.selectedVariant.stock !== -1 && this.selectedVariant.stock <= 0;
  }

  /** True when 1-5 units remain (show low-stock warning badge) */
  get isLowStock(): boolean {
    if (!this.selectedVariant) return false;
    const s = this.selectedVariant.stock;
    return s !== -1 && s > 0 && s <= 5;
  }

  increment(): void {
    if (this.quantity < this.maxStock) {
      this.quantity++;
      this.cdr.markForCheck();
    }
  }

  decrement(): void {
    if (this.quantity > 1) {
      this.quantity--;
      this.cdr.markForCheck();
    }
  }

  addToCart(product?: Product | null): void {
    if (!product || !this.selectedVariant || this.isOutOfStock) return;
    this.isAdding = true;
    this.cdr.markForCheck();

    const lang = (this.translate?.currentLang || 'ar') as LanguageCode;
    const safeQty = Math.min(this.quantity, this.maxStock);
    this.cartService.addToCart(product, this.selectedVariant, safeQty);
    this.toastService.show(
      this.translate.instant('PRODUCT.ADDED_TO_CART', { name: localizeField(product, 'name', lang) }),
      'success'
    );
    this.cartDrawerService.open();

    setTimeout(() => {
      this.isAdding = false;
      this.cdr.markForCheck();
    }, 600);
  }

  buyNow(product?: Product | null): void {
    if (!product || !this.selectedVariant || this.isOutOfStock) return;
    const safeQty = Math.min(this.quantity, this.maxStock);
    this.cartService.addToCart(product, this.selectedVariant, safeQty);
    this.router.navigate(['/checkout']);
  }

  addSuggestedToCart(product: Product): void {
    if (!product) return;
    const variant = product.variants?.[0];
    if (!variant || (variant.stock !== -1 && variant.stock <= 0)) {
      this.toastService.show(this.translate.instant('PRODUCT.OUT_OF_STOCK_MSG'), 'warning');
      return;
    }
    const lang = (this.translate?.currentLang || 'ar') as LanguageCode;
    this.cartService.addToCart(product, variant, 1);
    this.toastService.show(
      this.translate.instant('PRODUCT.ADDED_TO_CART', { name: localizeField(product, 'name', lang) }),
      'success'
    );
    this.cartDrawerService.open();
    this.cdr.markForCheck();
  }

  getMinPrice(product?: Product | null): number {
    if (!product?.variants?.length) return 0;
    const prices = product.variants.map(v => v.price).filter(p => typeof p === 'number' && !isNaN(p));
    return prices.length ? Math.min(...prices) : 0;
  }

  getOriginalPrice(product?: Product | null): number | null {
    if (!product?.variants?.length) return null;
    const variant = product.variants[0];
    if (variant?.originalPrice && variant.originalPrice > variant.price) {
      return variant.originalPrice;
    }
    return null;
  }

  // ─── Image Zoom & Lightbox Controls ───────────────────────────────────────
  onImageMouseMove(event: MouseEvent): void {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      return;
    }
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
      this.zoomOrigin = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
      this.isHoverZoomed = true;
      this.cdr.markForCheck();
    }
  }

  onImageMouseLeave(): void {
    this.isHoverZoomed = false;
    this.zoomOrigin = '50% 50%';
    this.cdr.markForCheck();
  }

  openLightbox(): void {
    this.isLightboxOpen = true;
    this.lightboxZoom = 1;
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    }
    this.cdr.markForCheck();
  }

  closeLightbox(): void {
    this.isLightboxOpen = false;
    this.lightboxZoom = 1;
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    }
    this.cdr.markForCheck();
  }

  zoomIn(event?: Event): void {
    if (event) event.stopPropagation();
    this.lightboxZoom = Math.min(3, +(this.lightboxZoom + 0.5).toFixed(1));
    this.cdr.markForCheck();
  }

  zoomOut(event?: Event): void {
    if (event) event.stopPropagation();
    this.lightboxZoom = Math.max(1, +(this.lightboxZoom - 0.5).toFixed(1));
    this.cdr.markForCheck();
  }

  resetZoom(event?: Event): void {
    if (event) event.stopPropagation();
    this.lightboxZoom = 1;
    this.cdr.markForCheck();
  }

  toggleLightboxZoom(event: MouseEvent): void {
    event.stopPropagation();
    this.lightboxZoom = this.lightboxZoom >= 2.5 ? 1 : +(this.lightboxZoom + 0.75).toFixed(1);
    this.cdr.markForCheck();
  }

  nextImage(event?: Event): void {
    if (event) event.stopPropagation();
    const thumbs = this.getThumbnails(this.product);
    if (thumbs.length <= 1) return;
    const current = this.getImageUrl(this.product);
    const idx = thumbs.indexOf(current);
    const nextIdx = (idx + 1) % thumbs.length;
    this.selectImage(thumbs[nextIdx]);
  }

  prevImage(event?: Event): void {
    if (event) event.stopPropagation();
    const thumbs = this.getThumbnails(this.product);
    if (thumbs.length <= 1) return;
    const current = this.getImageUrl(this.product);
    const idx = thumbs.indexOf(current);
    const prevIdx = (idx - 1 + thumbs.length) % thumbs.length;
    this.selectImage(thumbs[prevIdx]);
  }

  @HostListener('document:keydown', ['$event'])
  handleKeyboardNav(event: KeyboardEvent): void {
    if (!this.isLightboxOpen) return;
    if (event.key === 'Escape') {
      this.closeLightbox();
    } else if (event.key === 'ArrowRight') {
      this.translate.currentLang === 'ar' ? this.prevImage() : this.nextImage();
    } else if (event.key === 'ArrowLeft') {
      this.translate.currentLang === 'ar' ? this.nextImage() : this.prevImage();
    }
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    }
  }

  trackByVariant(_: number, item: Variant): number {
    return item.count;
  }

  trackById(_: number, p: Product): string {
    return p._id;
  }
}
