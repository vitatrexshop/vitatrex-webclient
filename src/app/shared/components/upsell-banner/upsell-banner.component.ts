import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import { CartService } from '../../../core/services/cart.service';
import { CartDrawerService } from '../../../core/services/cart-drawer.service';
import { OfferService } from '../../../core/services/offer.service';
import { LanguageService } from '../../../core/services/language.service';
import { localizeField } from '../../../core/utils/localize.util';
import { CartItem } from '../../../core/models/cart.model';
import { Offer } from '../../../core/models/offer.model';
import { environment } from '../../../../environments/environment';

const DISMISS_STORAGE_KEY = 'vitatrix_upsell_dismissed_signatures';

interface NormalizedCartProduct {
  id: string;
  slug: string;
  name: string;
  normalizedName: string;
  variantCounts: Set<number>;
  quantity: number;
}

@Component({
  selector: 'app-upsell-banner',
  templateUrl: './upsell-banner.component.html',
  styleUrls: ['./upsell-banner.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpsellBannerComponent implements OnInit, OnDestroy {
  @Input() context: 'drawer' | 'checkout' = 'drawer';

  suggestedOffer: Offer | null = null;
  matchedProductNames: string[] = [];
  isVisible = false;
  isLoading = true;

  private offers: Offer[] = [];
  private offersLoaded = false;
  private offersLoadingInFlight = false;
  private latestCartItems: CartItem[] = [];
  private currentCartSignature = '';
  private dismissedSignatures = new Set<string>();

  private readonly cartService = inject(CartService);
  private readonly cartDrawerService = inject(CartDrawerService);
  private readonly offerService = inject(OfferService);
  private readonly languageService = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.restoreDismissedSignatures();
    this.fetchOffers();

    this.cartService.cartItems$
      .pipe(takeUntil(this.destroy$))
      .subscribe((items) => {
        this.latestCartItems = items || [];
        if (!this.offersLoaded && !this.offersLoadingInFlight) {
          this.fetchOffers();
        }
        this.evaluateUpsell();
      });

    this.cartDrawerService.isOpen$
      .pipe(takeUntil(this.destroy$))
      .subscribe((isOpen) => {
        if (isOpen && !this.offersLoaded && !this.offersLoadingInFlight) {
          this.fetchOffers();
        } else if (isOpen) {
          this.evaluateUpsell();
        }
      });

    this.languageService.currentLang$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.evaluateUpsell();
      });
  }

  dismiss(): void {
    if (this.currentCartSignature) {
      this.dismissedSignatures.add(this.currentCartSignature);
      this.persistDismissedSignatures();
    }
    this.isVisible = false;
    this.suggestedOffer = null;
    this.matchedProductNames = [];
    this.cdr.markForCheck();
  }

  goToOffer(): void {
    if (!this.suggestedOffer) return;
    const targetIdentifier = this.suggestedOffer.slug || this.suggestedOffer._id;
    if (!targetIdentifier) return;
    if (this.context === 'drawer') {
      this.cartDrawerService.close();
    }
    this.router.navigate(['/offers', targetIdentifier]);
  }

  getSavings(offer: Offer): number {
    return Math.max(0, (Number(offer.originalPrice) || 0) - (Number(offer.offerPrice) || 0));
  }

  getTotalBottles(offer: Offer): number {
    if (!Array.isArray(offer?.items)) return 0;
    return offer.items.reduce((sum, item) => sum + Math.max(1, Number(item?.quantity) || 1), 0);
  }

  formatImage(url?: string): string {
    if (!url) return '';
    const raw = url.trim();
    if (raw.startsWith('http') || raw.startsWith('blob:') || raw.startsWith('assets/')) return raw;
    if (raw.startsWith('/uploads')) return `${environment.mediaBaseUrl}${raw}`;
    if (raw.startsWith('uploads')) return `${environment.mediaBaseUrl}/${raw}`;
    return raw;
  }

  private fetchOffers(): void {
    this.offersLoadingInFlight = true;
    this.offerService
      .getOffers()
      .pipe(
        catchError(() => of(null)),
        takeUntil(this.destroy$)
      )
      .subscribe((result) => {
        this.offersLoadingInFlight = false;
        this.isLoading = false;
        if (Array.isArray(result)) {
          this.offers = result;
          this.offersLoaded = true;
        }
        this.evaluateUpsell();
      });
  }

  private evaluateUpsell(): void {
    const items = this.latestCartItems || [];
    const cartOfferIds = new Set<string>();
    const productMap = new Map<string, NormalizedCartProduct>();
    let totalIndividualUnits = 0;

    for (const item of items) {
      if (this.isDealCartItem(item)) {
        const offerId = item.offerMeta?.offerId || String(item.product?._id || '').replace(/^offer_/, '');
        if (offerId) {
          cartOfferIds.add(offerId);
        }
        continue;
      }

      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (qty <= 0) continue;

      totalIndividualUnits += qty;

      const rawProd: any = item.product || {};
      const id = String(rawProd._id || rawProd.id || '').trim();
      const slug = String(rawProd.slug || '').trim().toLowerCase();
      const name = localizeField(rawProd, 'name', this.languageService.currentLang).trim();
      const normalizedName = this.normalizeText(name);
      const mapKey = id || slug || normalizedName;
      if (!mapKey) continue;

      const variantCount = Number(item.selectedVariant?.count) || 0;
      const existing = productMap.get(mapKey);
      if (existing) {
        existing.quantity += qty;
        if (variantCount > 0) {
          existing.variantCounts.add(variantCount);
        }
      } else {
        const counts = new Set<number>();
        if (variantCount > 0) {
          counts.add(variantCount);
        }
        productMap.set(mapKey, {
          id,
          slug,
          name,
          normalizedName,
          variantCounts: counts,
          quantity: qty,
        });
      }
    }

    const selectedProducts = Array.from(productMap.values());
    this.currentCartSignature = selectedProducts
      .map((p) => p.id || p.slug || p.normalizedName)
      .sort()
      .join(',');

    if (
      totalIndividualUnits < 2 ||
      selectedProducts.length === 0 ||
      !this.currentCartSignature ||
      this.dismissedSignatures.has(this.currentCartSignature)
    ) {
      this.hideBanner();
      return;
    }

    const activeOffers = (this.offers || []).filter(
      (offer) => Boolean(offer && offer.isActive && !cartOfferIds.has(offer._id))
    );

    if (activeOffers.length === 0) {
      this.hideBanner();
      return;
    }

    const candidates: { offer: Offer; matchedNames: string[]; score: number }[] = [];

    for (const offer of activeOffers) {
      const matchedMap = new Map<string, NormalizedCartProduct>();
      let variantMatches = 0;

      for (const offerItem of offer.items || []) {
        const matchedProduct = this.findMatchingCartProduct(offerItem?.product, selectedProducts);
        if (!matchedProduct) continue;

        const key = matchedProduct.id || matchedProduct.slug || matchedProduct.normalizedName;
        matchedMap.set(key, matchedProduct);

        const offerVariantCount = Number(offerItem?.variantCount) || 0;
        if (offerVariantCount > 0 && matchedProduct.variantCounts.has(offerVariantCount)) {
          variantMatches += 1;
        }
      }

      if (matchedMap.size === 0) continue;

      const matchedList = Array.from(matchedMap.values());
      const matchedUnits = matchedList.reduce((sum, p) => sum + p.quantity, 0);
      const matchedNames = matchedList.map((p) => p.name).filter(Boolean);
      const discountScore = (Number(offer.discountPercentage) || 0) * 0.1;
      const savingsScore = Math.min(20, this.getSavings(offer) * 0.01);

      const score =
        matchedMap.size * 100 +
        matchedUnits * 15 +
        variantMatches * 10 +
        discountScore +
        savingsScore;

      candidates.push({ offer, matchedNames, score });
    }

    if (candidates.length === 0) {
      this.hideBanner();
      return;
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];

    this.suggestedOffer = best.offer;
    this.matchedProductNames = best.matchedNames;
    this.isVisible = true;
    this.cdr.markForCheck();
  }

  private findMatchingCartProduct(
    offerProduct: unknown,
    cartProducts: NormalizedCartProduct[]
  ): NormalizedCartProduct | undefined {
    if (!offerProduct) return undefined;

    if (typeof offerProduct === 'string') {
      const targetId = offerProduct.trim();
      if (!targetId) return undefined;
      const normalizedTarget = this.normalizeText(targetId);
      return cartProducts.find(
        (cp) =>
          cp.id === targetId ||
          cp.slug === targetId.toLowerCase() ||
          cp.normalizedName === normalizedTarget
      );
    }

    if (typeof offerProduct === 'object') {
      const prodObj = offerProduct as Record<string, unknown>;
      const targetId = String(prodObj['_id'] || prodObj['id'] || '').trim();
      const targetSlug = String(prodObj['slug'] || '').trim().toLowerCase();
      const targetName = this.normalizeText(String(prodObj['name'] || ''));

      return cartProducts.find(
        (cp) =>
          (Boolean(targetId) && cp.id === targetId) ||
          (Boolean(targetSlug) && cp.slug === targetSlug) ||
          (Boolean(targetName) && cp.normalizedName === targetName)
      );
    }

    return undefined;
  }

  private isDealCartItem(item: CartItem): boolean {
    const rawId = String(item.product?._id || '');
    return (
      Boolean(item.isBundle) ||
      Boolean(item.isOffer) ||
      Boolean(item.bundleMeta) ||
      Boolean(item.offerMeta) ||
      rawId.startsWith('offer_') ||
      rawId.startsWith('bundle_')
    );
  }

  private normalizeText(value: string): string {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  private hideBanner(): void {
    this.isVisible = false;
    this.suggestedOffer = null;
    this.matchedProductNames = [];
    this.cdr.markForCheck();
  }

  private restoreDismissedSignatures(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const raw = sessionStorage.getItem(DISMISS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((sig) => {
          if (typeof sig === 'string' && sig) {
            this.dismissedSignatures.add(sig);
          }
        });
      }
    } catch {
      this.dismissedSignatures.clear();
    }
  }

  private persistDismissedSignatures(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      sessionStorage.setItem(
        DISMISS_STORAGE_KEY,
        JSON.stringify(Array.from(this.dismissedSignatures))
      );
    } catch {}
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
