import { Injectable, Injector } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest } from 'rxjs';
import { map, distinctUntilChanged, shareReplay, startWith } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import { AutoOfferSummary, CartItem, BundleCartMeta, OfferCartMeta } from '../models/cart.model';
import { Product, Variant } from '../models/product.model';
import { Offer, OfferItem } from '../models/offer.model';
import { StoreSettings } from '../models/settings.model';
import { AnalyticsService } from './analytics.service';
import { SettingsService } from './settings.service';

const CART_STORAGE_KEY = 'vitatrix_cart';

/**
 * Client-side shopping cart backed by a BehaviorSubject.
 * Supports standalone product variants, unified 3-slot bundles, and promotional offers.
 * Offers are stored as ONE atomic line item at the offer price — child products are
 * display-only metadata and do NOT accumulate price individually.
 * State is persisted to localStorage on every mutation so it survives page refreshes.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly _items$ = new BehaviorSubject<CartItem[]>(
    this.loadFromStorage()
  );

  constructor(
    private readonly analytics: AnalyticsService,
    private readonly settingsService: SettingsService,
    private readonly injector: Injector
  ) {}

  /** Raw list of cart items */
  readonly cartItems$: Observable<CartItem[]> = this._items$.asObservable();

  /** Total number of individual units (or bundles/offers) in the cart */
  readonly itemCount$: Observable<number> = this._items$.pipe(
    map((items) => items.reduce((sum, i) => sum + i.quantity, 0)),
    distinctUntilChanged()
  );

  /** Sum of all line totals (unitPrice x quantity) */
  readonly cartTotal$: Observable<number> = this._items$.pipe(
    map((items) => items.reduce((sum, i) => sum + i.itemTotal, 0)),
    distinctUntilChanged()
  );

  /**
   * Total quantity of individual (non-bundle, non-offer) product units.
   * Used to trigger the upsell banner at >= 2 units.
   */
  readonly individualUnitCount$: Observable<number> = this._items$.pipe(
    map((items) =>
      items
        .filter((i) => !this.isOfferOrBundleCartItem(i))
        .reduce((sum, i) => sum + i.quantity, 0)
    ),
    distinctUntilChanged()
  );

  readonly hasBundleOrOffer$: Observable<boolean> = this._items$.pipe(
    map((items) => items.some((i) => this.isOfferOrBundleCartItem(i))),
    distinctUntilChanged()
  );

  readonly showUpsell$: Observable<boolean> = this._items$.pipe(
    map((items) => {
      const hasDeal = items.some((i) => this.isOfferOrBundleCartItem(i));
      if (hasDeal) return false;
      const units = items
        .filter((i) => !this.isOfferOrBundleCartItem(i))
        .reduce((sum, i) => sum + i.quantity, 0);
      return units >= 2;
    }),
    distinctUntilChanged()
  );

  /**
   * Total savings = sum of (originalPrice - price) x quantity for items
   * where an originalPrice exists.
   */
  readonly discountSavings$: Observable<number> = this._items$.pipe(
    map((items) =>
      items.reduce((savings, item) => {
        const original = item.selectedVariant.originalPrice;
        if (original && original > item.selectedVariant.price) {
          return savings + (original - item.selectedVariant.price) * item.quantity;
        }
        return savings;
      }, 0)
    ),
    distinctUntilChanged()
  );

  readonly autoOfferSummary$: Observable<AutoOfferSummary> = combineLatest([
    this._items$,
    this.settingsService.getStoreSettings().pipe(
      startWith({
        autoCheapestOffer: {
          isEnabled: false,
          discountPercentage: 0,
          minItemsRequired: 2,
        },
      } as StoreSettings)
    ),
  ]).pipe(
    map(([items, settings]) => this.computeAutoOfferSummary(items, settings)),
    distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    shareReplay(1)
  );

  readonly autoOfferDiscount$: Observable<number> = this.autoOfferSummary$.pipe(
    map((summary) => summary.discountAmount),
    distinctUntilChanged()
  );

  readonly netCartTotal$: Observable<number> = this.autoOfferSummary$.pipe(
    map((summary) => summary.totalAfterAutoOffer),
    distinctUntilChanged()
  );

  isAutoOfferTarget(item: CartItem, summary: AutoOfferSummary | null): boolean {
    if (!summary || !summary.isEligible || summary.discountAmount <= 0) return false;
    if (item.isBundle || item.isOffer) return false;
    return `${item.product._id}-${item.selectedVariant.count}` === summary.cheapestItemKey;
  }

  private isOfferOrBundleCartItem(item: CartItem): boolean {
    const id = String(item.product?._id || '');
    return (
      Boolean(item.isBundle) ||
      Boolean(item.isOffer) ||
      Boolean(item.bundleMeta) ||
      Boolean(item.offerMeta) ||
      id.startsWith('offer_') ||
      id.startsWith('bundle_')
    );
  }

  private computeAutoOfferSummary(items: CartItem[], settings: StoreSettings): AutoOfferSummary {
    const roundCurrency = (val: number) => Math.round((Number(val) || 0) * 100) / 100;
    const subtotal = roundCurrency(items.reduce((sum, item) => sum + item.itemTotal, 0));

    const eligible = items.filter(
      (item) =>
        !this.isOfferOrBundleCartItem(item) &&
        (Number(item.selectedVariant?.price) || 0) > 0 &&
        (Number(item.quantity) || 0) > 0
    );

    let individualUnitCount = 0;
    let lowestItem: { price: number; key: string } | null = null;
    for (const item of eligible) {
      const unitPrice = Number(item.selectedVariant.price) || 0;
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      const key = `${item.product._id}-${item.selectedVariant.count}`;
      individualUnitCount += qty;
      if (!lowestItem || unitPrice < lowestItem.price) {
        lowestItem = { price: unitPrice, key };
      }
    }

    const config = settings?.autoCheapestOffer;
    const isEnabled = Boolean(config?.isEnabled);
    const discountPercentage = Math.min(100, Math.max(0, Number(config?.discountPercentage) || 0));
    const minItemsRequired = Math.max(2, Math.floor(Number(config?.minItemsRequired) || 2));

    let discountAmount = 0;
    let cheapestUnitPrice: number | null = null;
    let cheapestItemKey: string | null = null;
    const isEligible =
      isEnabled && discountPercentage > 0 && individualUnitCount >= minItemsRequired && Boolean(lowestItem);

    if (isEligible && lowestItem) {
      cheapestUnitPrice = lowestItem.price;
      cheapestItemKey = lowestItem.key;
      const rawDiscount = (cheapestUnitPrice * discountPercentage) / 100;
      discountAmount = Math.min(cheapestUnitPrice, roundCurrency(rawDiscount));
    }

    const showSingleItemHint = isEnabled && discountPercentage > 0 && individualUnitCount === 1;
    const totalAfterAutoOffer = Math.max(0, roundCurrency(subtotal - discountAmount));

    return {
      isEnabled,
      discountPercentage,
      minItemsRequired,
      individualUnitCount,
      isEligible,
      showSingleItemHint,
      cheapestItemKey,
      cheapestUnitPrice,
      discountAmount,
      subtotal,
      totalAfterAutoOffer,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Mutations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Add a standard product+variant to the cart.
   */
  addToCart(product: Product, variant: Variant, quantity = 1): void {
    const maxStock = variant.stock !== -1 ? variant.stock : 999;
    if (maxStock <= 0) return; // Out of stock guard
    const safeQty = Math.max(1, Math.min(quantity, maxStock));

    const current = this._items$.value;
    const existingIndex = current.findIndex(
      (i) => !i.isBundle && !i.isOffer && i.product._id === product._id && i.selectedVariant.count === variant.count
    );

    let updated: CartItem[];
    if (existingIndex > -1) {
      updated = current.map((item, idx) => {
        if (idx !== existingIndex) return item;
        const newQty = Math.min(item.quantity + safeQty, maxStock);
        return { ...item, quantity: newQty, itemTotal: variant.price * newQty };
      });
    } else {
      const newItem: CartItem = {
        product,
        selectedVariant: variant,
        quantity: safeQty,
        itemTotal: variant.price * safeQty,
        isBundle: false,
        isOffer: false,
      };
      updated = [...current, newItem];
    }

    this.publish(updated);

    // GA4: fire add_to_cart for the item that was just added/incremented
    const trackItem = updated.find(
      (i) => !i.isBundle && !i.isOffer && i.product._id === product._id && i.selectedVariant.count === variant.count
    );
    if (trackItem) {
      this.analytics.trackAddToCart({ ...trackItem, quantity: safeQty });
    }
  }

  /**
   * Add an entire unified Bundle (2 paid + 1 gift products) as a single cart line.
   * @param bundle  The bundle object from the API
   * @param paidProducts  Exactly 2 paid products chosen by the client (120-count)
   * @param giftProduct   Exactly 1 free gift product (60-count)
   * @param quantity  Number of bundles to add (default 1)
   */
  addBundleToCart(bundle: any, paidProducts: Product[], giftProduct: Product, quantity = 1): void {
    const bundleId = bundle._id || bundle.id || 'bundle';
    const bundlePrice = bundle.bundlePrice ?? 0;
    const originalPrice = bundle.originalPrice ?? bundlePrice;
    const discountPct = bundle.discountPercentage ?? 0;
    const giftOriginalPrice = giftProduct.variants?.find((v: any) => v.count === 60)?.price ?? 0;

    const allSelectedProducts = [...paidProducts, giftProduct];
    const includedNames = allSelectedProducts.map((p) => p.name);
    const includedSummary = paidProducts.map((p) => p.name).join(' + ') + ` + 🎁 ${giftProduct.name}`;

    // Unique synthetic ID based on bundle + sorted selected product IDs
    const sortedIds = [...allSelectedProducts.map((p) => p._id)].sort().join('_');
    const syntheticId = `bundle_${bundleId}_${sortedIds}`;

    const t = this.injector.get(TranslateService);
    const defaultBundleTitle = t.instant('SHOP.CUSTOM_BUNDLE');

    const bundleMeta: BundleCartMeta = {
      bundleId,
      bundleTitle: bundle.title || defaultBundleTitle,
      bundleImage: bundle.image || paidProducts[0]?.image || '',
      bundlePrice,
      originalPrice,
      discountPercentage: discountPct,
      paidProducts,
      giftProduct,
      includedSummary,
      includedItems: includedNames,
      giftProductOriginalPrice: giftOriginalPrice,
    };

    const syntheticProduct: Product = {
      _id: syntheticId,
      name: bundle.title || defaultBundleTitle,
      slug: bundle.slug || `bundle-${bundleId}`,
      category: 'bundle',
      description: bundle.description || includedSummary,
      benefits: [t.instant('CART.BUNDLE_PILL')],
      translations: bundle.translations
        ? {
            en: {
              name: bundle.translations.en?.title || '',
              description: bundle.translations.en?.description || '',
            },
          }
        : undefined,
      isBestSeller: true,
      isFeatured: true,
      image: bundle.image || paidProducts[0]?.image || '',
      isActive: true,
      variants: [
        {
          _id: `v_${syntheticId}`,
          count: 3,
          price: bundlePrice,
          originalPrice: originalPrice > bundlePrice ? originalPrice : null,
          discountPercentage: discountPct,
          stock: 99,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const variant = syntheticProduct.variants[0];

    const current = this._items$.value;
    const existingIndex = current.findIndex((i) => i.product._id === syntheticId);

    let updated: CartItem[];
    if (existingIndex > -1) {
      updated = current.map((item, idx) => {
        if (idx !== existingIndex) return item;
        const newQty = item.quantity + quantity;
        return { ...item, quantity: newQty, itemTotal: bundlePrice * newQty };
      });
    } else {
      const newItem: CartItem = {
        product: syntheticProduct,
        selectedVariant: variant,
        quantity,
        itemTotal: bundlePrice * quantity,
        isBundle: true,
        bundleMeta,
      };
      updated = [...current, newItem];
    }

    this.publish(updated);
  }

  /**
   * Add an entire promotional Offer as ONE single cart line item.
   *
   * CRITICAL: This method does NOT iterate over offer.items or call addToCart() per product.
   * The offer is treated as an atomic unit priced at offer.offerPrice.
   * Child product names are stored in offerMeta.includedItems for display only.
   *
   * @param offer     The Offer document from the API (must have offerPrice)
   * @param quantity  Number of offers to add (default 1)
   */
  addOfferToCart(offer: Offer, quantity = 1): void {
    const offerId = offer._id || (offer as any).id;
    const offerPrice = offer.offerPrice ?? (offer as any).discountedPrice ?? 0;
    const originalPrice = offer.originalPrice ?? offerPrice;
    const discountPct = offer.discountPercentage ?? 0;

    const t = this.injector.get(TranslateService);
    const includedItems: string[] = (offer.items ?? [])
      .map((item: OfferItem) => {
        if (item.product && typeof item.product === 'object') {
          const prod = item.product as Product;
          const name = prod.name ?? '';
          if (!name) return '';
          const vCount = item.variantCount || prod.variants?.[0]?.count || null;
          const qtyNum = Math.max(1, Number(item.quantity) || 1);
          const sizeLabel = vCount
            ? ` (${t.instant('BUNDLE_BUILDER.PACK_COUNT', { count: vCount })})`
            : '';
          return `${name}${sizeLabel} × ${qtyNum}`;
        }
        return '';
      })
      .filter((name: string) => name.length > 0);

    const includedSummary = includedItems.join(' + ');

    // Synthetic product ID to deduplicate same offer in cart
    const syntheticId = `offer_${offerId}`;

    const offerMeta: OfferCartMeta = {
      offerId,
      offerTitle: offer.title,
      offerImage: offer.image,
      offerPrice,
      originalPrice,
      discountPercentage: discountPct,
      includedItems,
      includedSummary,
    };

    // Synthetic Product/Variant shells so the CartItem interface stays satisfied.
    // These shells are NEVER sent to the backend — only offerMeta.offerId is.
    const syntheticProduct: Product = {
      _id: syntheticId,
      name: offer.title,
      slug: offer.slug || `offer-${offerId}`,
      category: 'offer',
      description: offer.description || includedSummary,
      benefits: [],
      translations: offer.translations
        ? {
            en: {
              name: offer.translations.en?.title || '',
              description: offer.translations.en?.description || '',
            },
          }
        : undefined,
      isBestSeller: false,
      isFeatured: false,
      image: offer.image,
      isActive: true,
      variants: [
        {
          _id: `v_${syntheticId}`,
          count: 1,
          price: offerPrice,
          originalPrice: originalPrice > offerPrice ? originalPrice : null,
          discountPercentage: discountPct,
          stock: 99,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const syntheticVariant = syntheticProduct.variants[0];

    const current = this._items$.value;
    const existingIndex = current.findIndex((i) => i.isOffer && i.product._id === syntheticId);

    let updated: CartItem[];
    if (existingIndex > -1) {
      updated = current.map((item, idx) => {
        if (idx !== existingIndex) return item;
        const newQty = item.quantity + quantity;
        return { ...item, quantity: newQty, itemTotal: offerPrice * newQty };
      });
    } else {
      const newItem: CartItem = {
        product: syntheticProduct,
        selectedVariant: syntheticVariant,
        quantity,
        itemTotal: offerPrice * quantity,
        isOffer: true,
        isBundle: false,
        offerMeta,
      };
      updated = [...current, newItem];
    }

    this.publish(updated);
  }

  /**
   * Remove a specific product, bundle, or offer from the cart.
   */
  removeFromCart(productId: string, variantCount: number): void {
    const removing = this._items$.value.find(
      (i) => i.product._id === productId && i.selectedVariant.count === variantCount
    );
    const updated = this._items$.value.filter(
      (i) => !(i.product._id === productId && i.selectedVariant.count === variantCount)
    );
    this.publish(updated);

    // GA4: fire remove_from_cart for the item that was removed
    if (removing) {
      this.analytics.trackRemoveFromCart(removing);
    }
  }

  /**
   * Set an explicit quantity for a cart line.
   * Passing qty <= 0 removes the item entirely.
   */
  updateQuantity(productId: string, variantCount: number, qty: number): void {
    if (qty <= 0) {
      this.removeFromCart(productId, variantCount);
      return;
    }
    const updated = this._items$.value.map((item) => {
      if (item.product._id !== productId || item.selectedVariant.count !== variantCount) {
        return item;
      }
      const maxStock = item.selectedVariant.stock !== -1 ? item.selectedVariant.stock : 999;
      const safeQty = Math.min(qty, maxStock);
      return { ...item, quantity: safeQty, itemTotal: item.selectedVariant.price * safeQty };
    });
    this.publish(updated);
  }

  /** Empty the cart and clear localStorage */
  clearCart(): void {
    this.publish([]);
  }

  /** Synchronous snapshot for use in guards */
  get snapshot(): CartItem[] {
    return this._items$.value;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Private helpers
  // ─────────────────────────────────────────────────────────────────────────────

  private publish(items: CartItem[]): void {
    this._items$.next(items);
    this.persistToStorage(items);
  }

  private loadFromStorage(): CartItem[] {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  }

  private persistToStorage(items: CartItem[]): void {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Storage quota exceeded or private browsing — fail silently
    }
  }
}
