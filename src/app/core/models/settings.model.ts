import { ApiResponse } from './api-response.model';

export interface HeroSettings {
  heroImageUrl?: string;
  heroMobileImageUrl?: string;
  brandName?: string;
  slogan?: string;
  translations?: {
    en?: {
      brandName?: string;
      slogan?: string;
    };
  };
  createdAt?: string;
  updatedAt?: string;
}

export type HeroSettingsResponse = ApiResponse<HeroSettings>;

export interface PromoVideoSettings {
  videoUrl?: string;
  posterImageUrl?: string;
  title?: string;
  subtitle?: string;
  isActive?: boolean;
  translations?: {
    en?: {
      title?: string;
      subtitle?: string;
    };
  };
}

export type PromoVideoSettingsResponse = ApiResponse<PromoVideoSettings>;

export interface ShippingSettings {
  _id?: string;
  freeShippingThreshold: number;
  isFreeShippingEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type ShippingSettingsResponse = ApiResponse<ShippingSettings>;

export interface MarqueeSettings {
  isEnabled: boolean;
  items: string[];
  translations?: {
    en?: {
      items?: string[];
    };
  };
}

export type MarqueeSettingsResponse = ApiResponse<MarqueeSettings>;

export interface AutoCheapestOfferSettings {
  isEnabled: boolean;
  discountPercentage: number;
  minItemsRequired: number;
}

export interface StoreSettings {
  _id?: string;
  siteLocked?: boolean;
  autoCheapestOffer: AutoCheapestOfferSettings;
  createdAt?: string;
  updatedAt?: string;
}

export type StoreSettingsResponse = ApiResponse<StoreSettings>;
