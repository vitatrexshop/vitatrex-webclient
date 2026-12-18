import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { ApiService } from './api.service';
import {
  AutoCheapestOfferSettings,
  HeroSettings,
  MarqueeSettings,
  PromoVideoSettings,
  ShippingSettings,
  StoreSettings,
} from '../models/settings.model';

const HERO_SETTINGS_API        = '/settings/hero';
const PROMO_VIDEO_SETTINGS_API = '/settings/promo-video';
const SHIPPING_SETTINGS_API    = '/settings/shipping';
const MARQUEE_SETTINGS_API     = '/settings/marquee';
const STORE_SETTINGS_API       = '/settings';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private shippingSettings$?: Observable<ShippingSettings>;
  private marqueeSettings$?: Observable<MarqueeSettings>;
  private storeSettings$?: Observable<StoreSettings>;

  constructor(private readonly api: ApiService) {}

  /** Fetch dynamic hero banner settings from GET /api/v1/settings/hero */
  getHeroSettings(): Observable<HeroSettings> {
    return this.api.get<HeroSettings>(HERO_SETTINGS_API).pipe(
      map((res: any) => (res?.data ?? res) as HeroSettings)
    );
  }

  /** Fetch dynamic promo video settings from GET /api/v1/settings/promo-video */
  getPromoVideoSettings(): Observable<PromoVideoSettings> {
    return this.api.get<PromoVideoSettings>(PROMO_VIDEO_SETTINGS_API).pipe(
      map((res: any) => (res?.data ?? res) as PromoVideoSettings)
    );
  }

  /** Fetch dynamic shipping settings (free shipping threshold) from GET /api/v1/settings/shipping */
  getShippingSettings(): Observable<ShippingSettings> {
    if (!this.shippingSettings$) {
      this.shippingSettings$ = this.api.get<ShippingSettings>(SHIPPING_SETTINGS_API).pipe(
        map((res: any) => {
          const raw = res?.data ?? res;
          return {
            freeShippingThreshold: typeof raw?.freeShippingThreshold === 'number' ? raw.freeShippingThreshold : 500,
            isFreeShippingEnabled: raw?.isFreeShippingEnabled !== false,
          } as ShippingSettings;
        }),
        shareReplay(1)
      );
    }
    return this.shippingSettings$;
  }

  getMarqueeSettings(): Observable<MarqueeSettings> {
    if (!this.marqueeSettings$) {
      this.marqueeSettings$ = this.api.get<MarqueeSettings>(MARQUEE_SETTINGS_API).pipe(
        map((res: any) => {
          const raw = res?.data ?? res;
          const enItems = raw?.translations?.en?.items;
          return {
            isEnabled: raw?.isEnabled !== false,
            items: Array.isArray(raw?.items) ? raw.items : [],
            translations: Array.isArray(enItems)
              ? { en: { items: enItems } }
              : undefined,
          } as MarqueeSettings;
        }),
        catchError(() => of({ isEnabled: true, items: [] } as MarqueeSettings)),
        shareReplay(1)
      );
    }
    return this.marqueeSettings$;
  }

  getStoreSettings(): Observable<StoreSettings> {
    if (!this.storeSettings$) {
      const fallback: StoreSettings = {
        autoCheapestOffer: {
          isEnabled: false,
          discountPercentage: 0,
          minItemsRequired: 2,
        },
      };
      this.storeSettings$ = this.api.get<StoreSettings>(STORE_SETTINGS_API).pipe(
        map((res: any) => {
          const raw = res?.data ?? res;
          const offer = raw?.autoCheapestOffer as Partial<AutoCheapestOfferSettings> | undefined;
          return {
            autoCheapestOffer: {
              isEnabled: Boolean(offer?.isEnabled),
              discountPercentage: Math.min(100, Math.max(0, Number(offer?.discountPercentage) || 0)),
              minItemsRequired: Math.max(2, Math.floor(Number(offer?.minItemsRequired) || 2)),
            },
          } as StoreSettings;
        }),
        catchError(() => of(fallback)),
        shareReplay(1)
      );
    }
    return this.storeSettings$;
  }
}


