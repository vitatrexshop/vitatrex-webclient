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
import { combineLatest, of, Subject } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import { CartService } from '../../../core/services/cart.service';
import { CartDrawerService } from '../../../core/services/cart-drawer.service';
import { OfferService } from '../../../core/services/offer.service';
import { Offer } from '../../../core/models/offer.model';
import { environment } from '../../../../environments/environment';

const DISMISS_KEY = 'vitatrix_upsell_dismissed';

@Component({
  selector: 'app-upsell-banner',
  templateUrl: './upsell-banner.component.html',
  styleUrls: ['./upsell-banner.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpsellBannerComponent implements OnInit, OnDestroy {
  @Input() context: 'drawer' | 'checkout' = 'drawer';

  suggestedOffer: Offer | null = null;
  isVisible = false;
  isLoading = true;

  private readonly cartService = inject(CartService);
  private readonly cartDrawerService = inject(CartDrawerService);
  private readonly offerService = inject(OfferService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    if (this.isSessionDismissed()) {
      this.isVisible = false;
      this.isLoading = false;
      this.cdr.markForCheck();
      return;
    }

    combineLatest([
      this.cartService.showUpsell$,
      this.offerService.getOffers().pipe(catchError(() => of([] as Offer[]))),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([shouldShow, offers]) => {
        this.isLoading = false;
        if (!shouldShow || this.isSessionDismissed()) {
          this.isVisible = false;
          this.suggestedOffer = null;
          this.cdr.markForCheck();
          return;
        }

        const now = Date.now();
        const cartItems = this.cartService.snapshot;
        const cartProductIds = new Set(
          cartItems
            .filter((i) => !i.isBundle && !i.isOffer)
            .map((i) => i.product._id)
        );

        const activeOffers = (offers || []).filter((o) => {
          if (!o.isActive) return false;
          if (o.startDate && new Date(o.startDate).getTime() > now) return false;
          if (o.endDate && new Date(o.endDate).getTime() < now) return false;
          return true;
        });

        const maxPrice = activeOffers.reduce((m, o) => Math.max(m, o.offerPrice), 0);

        const scored = activeOffers.map((offer) => {
          let score = 0;

          const hasCartProduct = (offer.items || []).some((item) => {
            if (!item?.product) return false;
            const id = typeof item.product === 'string' ? item.product : item.product._id;
            return cartProductIds.has(id);
          });
          if (hasCartProduct) score += 3;

          if (maxPrice > 0) score += 2 * (offer.offerPrice / maxPrice);

          if (offer.badgeText) score += 1;

          return { offer, score };
        });

        scored.sort((a, b) => b.score - a.score);

        this.suggestedOffer = scored[0]?.offer ?? null;
        this.isVisible = !!this.suggestedOffer;
        this.cdr.markForCheck();
      });
  }

  dismiss(): void {
    if (isPlatformBrowser(this.platformId)) {
      sessionStorage.setItem(DISMISS_KEY, '1');
    }
    this.isVisible = false;
    this.suggestedOffer = null;
    this.cdr.markForCheck();
  }

  goToOffer(): void {
    if (!this.suggestedOffer) return;
    const slug = this.suggestedOffer.slug;
    if (this.context === 'drawer') {
      this.cartDrawerService.close();
    }
    this.router.navigate(['/offers', slug]);
  }

  getSavings(offer: Offer): number {
    return Math.max(0, offer.originalPrice - offer.offerPrice);
  }

  formatImage(url?: string): string {
    if (!url) return '';
    const raw = url.trim();
    if (raw.startsWith('http') || raw.startsWith('blob:') || raw.startsWith('assets/')) return raw;
    if (raw.startsWith('/uploads')) return `${environment.mediaBaseUrl}${raw}`;
    if (raw.startsWith('uploads')) return `${environment.mediaBaseUrl}/${raw}`;
    return raw;
  }

  private isSessionDismissed(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
