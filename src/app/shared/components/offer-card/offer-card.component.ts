import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input } from '@angular/core';
import { Router } from '@angular/router';
import { Offer, OfferItem } from '../../../core/models/offer.model';
import { Product } from '../../../core/models/product.model';
import { CartService } from '../../../core/services/cart.service';
import { CartDrawerService } from '../../../core/services/cart-drawer.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-offer-card',
  templateUrl: './offer-card.component.html',
  styleUrls: ['./offer-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfferCardComponent {
  @Input() offer!: Offer;

  isAdding = false;

  constructor(
    private readonly cartService: CartService,
    private readonly cartDrawer: CartDrawerService,
    private readonly cdr: ChangeDetectorRef,
    private readonly router: Router
  ) {}

  goToOfferDetails(offer: Offer): void {
    const identifier = offer?.slug || offer?._id;
    if (!identifier) return;
    this.router.navigate(['/offers', identifier]);
  }

  addToCart(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.offer || this.isAdding) return;

    this.isAdding = true;
    this.cdr.markForCheck();

    this.cartService.addOfferToCart(this.offer, 1);
    this.cartDrawer.open();

    setTimeout(() => {
      this.isAdding = false;
      this.cdr.markForCheck();
    }, 1200);
  }

  getSavings(offer: Offer): number {
    return Math.max(0, (Number(offer?.originalPrice) || 0) - (Number(offer?.offerPrice) || 0));
  }

  getTotalBottles(offer: Offer): number {
    if (!Array.isArray(offer?.items)) return 0;
    return offer.items.reduce((sum, ci) => sum + Math.max(1, Number(ci?.quantity) || 1), 0);
  }

  getItemProductName(item: OfferItem): string {
    if (item.product && typeof item.product === 'object') {
      return (item.product as Product).name;
    }
    return '';
  }

  hasPopulatedItems(): boolean {
    return this.offer?.items?.some((i) => typeof i.product === 'object') ?? false;
  }

  formatMediaUrl(url?: string): string {
    if (!url) return '';
    const raw = url.trim();
    if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('blob:') || raw.startsWith('assets/')) {
      return raw;
    }
    if (raw.startsWith('/uploads')) return `${environment.mediaBaseUrl}${raw}`;
    if (raw.startsWith('uploads')) return `${environment.mediaBaseUrl}/${raw}`;
    return raw;
  }
}
