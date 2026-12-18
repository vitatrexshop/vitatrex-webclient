import { ApiResponse } from './api-response.model';
import { Product } from './product.model';

export interface OfferItem {
  product: string | Product;
  variantCount?: number | null;
  quantity: number;
}

export interface Offer {
  _id: string;
  title: string;
  slug: string;
  description: string;
  image: string;
  images?: string[];
  badgeText: string | null;
  translations?: {
    en?: {
      title?: string;
      description?: string;
      badgeText?: string | null;
    };
  };
  items: OfferItem[];
  originalPrice: number;
  offerPrice: number;
  discountPercentage: number;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OfferPayload {
  title: string;
  slug?: string;
  description?: string;
  image: string;
  images?: string[];
  badgeText?: string | null;
  items: { product: string; variantCount?: number | null; quantity: number }[];
  originalPrice: number;
  offerPrice: number;
  isActive?: boolean;
  startDate?: string | null;
  endDate?: string | null;
}

export type OfferResponse = ApiResponse<Offer>;
export type OfferListResponse = ApiResponse<Offer[]>;
