import { Injectable } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, firstValueFrom, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, shareReplay, tap, timeout } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiService } from './api.service';
import {
  AutoCheapestOfferSettings,
  HeroSettings,
  MarqueeSettings,
  PromoVideoSettings,
  ShippingSettings,
  StoreSettings,
} from '../models/settings.model';

const HERO_SETTINGS_API = '/settings/hero';
const PROMO_VIDEO_SETTINGS_API = '/settings/promo-video';
const SHIPPING_SETTINGS_API = '/settings/shipping';
const MARQUEE_SETTINGS_API = '/settings/marquee';
const STORE_SETTINGS_API = '/settings';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly silentHttp: HttpClient;
  private shippingSettings$?: Observable<ShippingSettings>;
  private marqueeSettings$?: Observable<MarqueeSettings>;
  private storeSettingsLoaded = false;

  private readonly _storeSettings$ = new BehaviorSubject<StoreSettings>({
    siteLocked: Boolean(environment.siteLocked),
    autoCheapestOffer: {
      isEnabled: false,
      discountPercentage: 0,
      minItemsRequired: 2,
    },
  });

  readonly siteLocked$: Observable<boolean> = this._storeSettings$.pipe(
    map((s) => Boolean(s.siteLocked)),
    distinctUntilChanged()
  );

  constructor(
    private readonly api: ApiService,
    httpBackend: HttpBackend
  ) {
    this.silentHttp = new HttpClient(httpBackend);
  }

  get isSiteLocked(): boolean {
    return Boolean(this._storeSettings$.value.siteLocked);
  }

  loadInitialStoreSettings(): Promise<void> {
    return firstValueFrom(
      this.refreshStoreSettings().pipe(
        timeout(3500),
        catchError(() => of(this._storeSettings$.value))
      )
    ).then(() => undefined);
  }

  refreshStoreSettings(): Observable<StoreSettings> {
    const base = (environment.apiUrl || '').replace(/\/+$/, '');
    const url = `${base}${STORE_SETTINGS_API}?_t=${Date.now()}`;
    return this.silentHttp.get<any>(url).pipe(
      map((res: any) => this.normalizeStoreSettings(res?.data ?? res)),
      tap((normalized) => {
        this.storeSettingsLoaded = true;
        this._storeSettings$.next(normalized);
      }),
      catchError(() => {
        this.storeSettingsLoaded = true;
        return of(this._storeSettings$.value);
      })
    );
  }

  getStoreSettings(): Observable<StoreSettings> {
    if (!this.storeSettingsLoaded) {
      this.refreshStoreSettings().subscribe();
    }
    return this._storeSettings$.asObservable();
  }

  getHeroSettings(): Observable<HeroSettings> {
    return this.api.get<HeroSettings>(HERO_SETTINGS_API).pipe(
      map((res: any) => (res?.data ?? res) as HeroSettings)
    );
  }

  getPromoVideoSettings(): Observable<PromoVideoSettings> {
    return this.api.get<PromoVideoSettings>(`${PROMO_VIDEO_SETTINGS_API}?_t=${Date.now()}`).pipe(
      map((res: any) => (res?.data ?? res) as PromoVideoSettings)
    );
  }

  getShippingSettings(): Observable<ShippingSettings> {
    if (!this.shippingSettings$) {
      this.shippingSettings$ = this.api.get<ShippingSettings>(SHIPPING_SETTINGS_API).pipe(
        map((res: any) => {
          const raw = res?.data ?? res;
          return {
            freeShippingThreshold:
              typeof raw?.freeShippingThreshold === 'number' ? raw.freeShippingThreshold : 500,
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
      this.marqueeSettings$ = this.api
        .get<MarqueeSettings>(`${MARQUEE_SETTINGS_API}?_t=${Date.now()}`)
        .pipe(
          map((res: any) => {
            const raw = res?.data ?? res;
            const enItems = raw?.translations?.en?.items;
            return {
              isEnabled: raw?.isEnabled !== false,
              items: Array.isArray(raw?.items) ? raw.items : [],
              translations: Array.isArray(enItems) ? { en: { items: enItems } } : undefined,
            } as MarqueeSettings;
          }),
          catchError(() => of({ isEnabled: true, items: [] } as MarqueeSettings)),
          shareReplay(1)
        );
    }
    return this.marqueeSettings$;
  }

  private normalizeStoreSettings(raw: any): StoreSettings {
    const offer = raw?.autoCheapestOffer as Partial<AutoCheapestOfferSettings> | undefined;
    const siteLocked =
      typeof raw?.siteLocked === 'boolean'
        ? raw.siteLocked
        : Boolean(environment.siteLocked);

    return {
      _id: raw?._id,
      siteLocked,
      autoCheapestOffer: {
        isEnabled: Boolean(offer?.isEnabled),
        discountPercentage: Math.min(100, Math.max(0, Number(offer?.discountPercentage) || 0)),
        minItemsRequired: Math.max(2, Math.floor(Number(offer?.minItemsRequired) || 2)),
      },
      createdAt: raw?.createdAt,
      updatedAt: raw?.updatedAt,
    };
  }
}
