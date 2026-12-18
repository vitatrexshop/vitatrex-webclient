import { Injectable, Injector, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, EMPTY, Observable, combineLatest } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { ApiService } from './api.service';
import { CartService } from './cart.service';
import { ToastService } from './toast.service';
import {
  ApplyCouponRequest,
  ApplyCouponResponse,
  Coupon,
  CreateCouponRequest,
  UpdateCouponRequest,
} from '../models/coupon.model';
import { ApiResponse } from '../models/api-response.model';

const COUPONS_API = '/coupons';
const ADMIN_COUPONS_API = '/admin/coupons';
const APPLIED_COUPON_KEY = 'vitatrix_applied_coupon';

@Injectable({ providedIn: 'root' })
export class CouponService {
  private readonly api = inject(ApiService);
  private readonly cartService = inject(CartService);
  private readonly toastService = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly _appliedCoupon$ = new BehaviorSubject<ApplyCouponResponse | null>(
    this.loadStoredCoupon()
  );
  private readonly _removalNotice$ = new BehaviorSubject<string | null>(null);

  readonly appliedCoupon$ = this._appliedCoupon$.asObservable();
  readonly removalNotice$ = this._removalNotice$.asObservable();

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      combineLatest([
        this.cartService.cartItems$,
        this.cartService.hasBundleOrOffer$,
        this.cartService.autoOfferDiscount$,
      ])
        .pipe(
          map(([items, hasOffers, autoOfferDiscount]) => {
            const sig = JSON.stringify(
              (items || []).map((i) => ({
                id: i.product?._id,
                v: i.selectedVariant?.count,
                q: i.quantity,
                p: i.selectedVariant?.price,
                o: Boolean(i.isOffer),
                b: Boolean(i.isBundle),
              }))
            );
            return { items, hasOffers, autoOfferDiscount, sig };
          }),
          distinctUntilChanged(
            (a, b) =>
              a.sig === b.sig &&
              a.hasOffers === b.hasOffers &&
              a.autoOfferDiscount === b.autoOfferDiscount
          ),
          switchMap(({ items, hasOffers, autoOfferDiscount }) => {
            const current = this._appliedCoupon$.value;
            if (!current) return EMPTY;

            if (!items || items.length === 0) {
              this.clearAppliedCoupon(false);
              return EMPTY;
            }

            const hasActiveOffer = hasOffers || autoOfferDiscount > 0;
            if (current.allowWithOffers === false && hasActiveOffer) {
              this.clearAppliedCoupon(false);
              const notice = this.injector
                .get(TranslateService)
                .instant('COUPON.AUTO_REMOVED_WITH_OFFERS');
              this._removalNotice$.next(notice);
              this.toastService.show(notice, 'warning');
              return EMPTY;
            }

            const cartItemsPayload = items.map((item) => ({
              price:
                item.isOffer && item.offerMeta
                  ? item.offerMeta.offerPrice
                  : item.isBundle && item.bundleMeta
                  ? item.bundleMeta.bundlePrice
                  : item.selectedVariant?.price ??
                    (item.itemTotal ? item.itemTotal / (item.quantity || 1) : 0),
              quantity: item.quantity,
              name:
                item.isOffer && item.offerMeta
                  ? item.offerMeta.offerTitle
                  : item.isBundle && item.bundleMeta
                  ? item.bundleMeta.bundleTitle
                  : item.product?.name ?? 'Product',
              isOffer: Boolean(item.isOffer),
              isBundle: Boolean(item.isBundle),
            }));

            return this.api
              .post<ApplyCouponResponse>(`${COUPONS_API}/apply`, {
                code: current.appliedCouponCode,
                cartItems: cartItemsPayload,
                hasOffers: hasActiveOffer,
              })
              .pipe(
                map((res: any) => {
                  const applied = (res?.data ?? res) as ApplyCouponResponse;
                  this.setAppliedCoupon(applied);
                  return applied;
                }),
                catchError((err) => {
                  if (err?.status === 400 || err?.status === 404) {
                    const msg =
                      err?.error?.message ||
                      this.injector.get(TranslateService).instant('COUPON.AUTO_REMOVED_WITH_OFFERS');
                    this.clearAppliedCoupon(false);
                    this._removalNotice$.next(msg);
                    this.toastService.show(msg, 'warning');
                  }
                  return EMPTY;
                })
              );
          })
        )
        .subscribe();
    }
  }

  get appliedCouponSnapshot(): ApplyCouponResponse | null {
    return this._appliedCoupon$.value;
  }

  applyCoupon(payload: ApplyCouponRequest): Observable<ApplyCouponResponse> {
    return this.api
      .post<ApplyCouponResponse>(`${COUPONS_API}/apply`, payload)
      .pipe(
        map((res: any) => {
          const applied = (res?.data ?? res) as ApplyCouponResponse;
          this.setAppliedCoupon(applied);
          this._removalNotice$.next(null);
          return applied;
        })
      );
  }

  setAppliedCoupon(coupon: ApplyCouponResponse | null): void {
    this._appliedCoupon$.next(coupon);
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      if (coupon) {
        sessionStorage.setItem(APPLIED_COUPON_KEY, JSON.stringify(coupon));
      } else {
        sessionStorage.removeItem(APPLIED_COUPON_KEY);
      }
    } catch {
      return;
    }
  }

  clearAppliedCoupon(clearNotice = true): void {
    this.setAppliedCoupon(null);
    if (clearNotice) {
      this._removalNotice$.next(null);
    }
  }

  clearRemovalNotice(): void {
    this._removalNotice$.next(null);
  }

  private loadStoredCoupon(): ApplyCouponResponse | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    try {
      const raw = sessionStorage.getItem(APPLIED_COUPON_KEY);
      return raw ? (JSON.parse(raw) as ApplyCouponResponse) : null;
    } catch {
      return null;
    }
  }

  getAllCoupons(): Observable<Coupon[]> {
    return this.api
      .get<Coupon[]>(ADMIN_COUPONS_API)
      .pipe(
        map((res: any) => {
          const raw = res?.data ?? res;
          return Array.isArray(raw) ? raw : raw?.coupons ?? [];
        })
      );
  }

  createCoupon(payload: CreateCouponRequest): Observable<Coupon> {
    return this.api
      .post<Coupon>(ADMIN_COUPONS_API, payload)
      .pipe(map((res: any) => (res?.data ?? res) as Coupon));
  }

  updateCoupon(id: string, payload: UpdateCouponRequest): Observable<Coupon> {
    return this.api
      .put<Coupon>(`${ADMIN_COUPONS_API}/${id}`, payload)
      .pipe(map((res: any) => (res?.data ?? res) as Coupon));
  }

  deleteCoupon(id: string): Observable<ApiResponse<null>> {
    return this.api.delete<null>(`${ADMIN_COUPONS_API}/${id}`);
  }

  toggleCoupon(id: string): Observable<Coupon> {
    return this.api
      .patch<Coupon>(`${ADMIN_COUPONS_API}/${id}/toggle`, {})
      .pipe(map((res: any) => (res?.data ?? res) as Coupon));
  }
}
