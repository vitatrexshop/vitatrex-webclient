import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { BehaviorSubject, Observable, combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';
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
const REMOVAL_NOTICE_TEXT =
  'تم إزالة كود الخصم تلقائياً لأن هذا الكود غير صالح للاستخدام مع العروض الحالية';

@Injectable({ providedIn: 'root' })
export class CouponService {
  private readonly api = inject(ApiService);
  private readonly cartService = inject(CartService);
  private readonly toastService = inject(ToastService);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly _appliedCoupon$ = new BehaviorSubject<ApplyCouponResponse | null>(
    this.loadStoredCoupon()
  );
  private readonly _removalNotice$ = new BehaviorSubject<string | null>(null);

  readonly appliedCoupon$ = this._appliedCoupon$.asObservable();
  readonly removalNotice$ = this._removalNotice$.asObservable();

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      combineLatest([this.cartService.cartItems$, this.cartService.hasBundleOrOffer$]).subscribe(
        ([items, hasOffers]) => {
          const current = this._appliedCoupon$.value;
          if (!current) return;

          if (!items || items.length === 0) {
            this.clearAppliedCoupon(false);
            return;
          }

          if (current.allowWithOffers === false && hasOffers) {
            this.clearAppliedCoupon(false);
            this._removalNotice$.next(REMOVAL_NOTICE_TEXT);
            this.toastService.show(REMOVAL_NOTICE_TEXT, 'warning');
          }
        }
      );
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
