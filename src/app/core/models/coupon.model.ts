// ─── Coupon Domain Models ──────────────────────────────────────────────────────

export type DiscountType = 'percentage' | 'fixed';

export interface Coupon {
  _id: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  minCartValue: number;
  usageLimit: number;
  usageCount: number;
  expiryDate: string; // ISO string
  isActive: boolean;
  allowWithOffers?: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CouponCartItem {
  price: number;
  quantity: number;
  name: string;
  isOffer?: boolean;
  isBundle?: boolean;
  itemType?: 'PRODUCT' | 'OFFER';
}

export interface ApplyCouponRequest {
  code: string;
  cartItems: CouponCartItem[];
  hasOffers?: boolean;
}

export interface ApplyCouponResponse {
  success: boolean;
  appliedCouponCode: string;
  allowWithOffers?: boolean;
  subtotal: number;
  autoOfferDiscount?: number;
  lowestItemPrice: number;
  discountAmount: number;
  grandTotal: number;
}

export interface CreateCouponRequest {
  code?: string;
  discountType: DiscountType;
  discountValue: number;
  minCartValue?: number;
  usageLimit?: number;
  expiryDate: string;
  isActive?: boolean;
  allowWithOffers?: boolean;
  description?: string;
}

export interface UpdateCouponRequest extends Partial<CreateCouponRequest> {}
