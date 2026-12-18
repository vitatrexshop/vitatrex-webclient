import { NgModule } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';

import { HeaderComponent } from './components/header/header.component';
import { FooterComponent } from './components/footer/footer.component';
import { AnnouncementBarComponent } from './components/announcement-bar/announcement-bar.component';
import { ProductCardComponent } from './components/product-card/product-card.component';
import { OfferCardComponent } from './components/offer-card/offer-card.component';
import { CartDrawerComponent } from './components/cart-drawer/cart-drawer.component';
import { LoadingSpinnerComponent } from './components/loading-spinner/loading-spinner.component';
import { BadgeComponent } from './components/badge/badge.component';
import { ToastComponent } from './components/toast/toast.component';
import { MarqueeBarComponent } from './components/marquee-bar/marquee-bar.component';
import { MobileBottomNavComponent } from './components/mobile-bottom-nav/mobile-bottom-nav.component';
import { FloatingWhatsappComponent } from './components/floating-whatsapp/floating-whatsapp.component';
import { HighlightPipe } from './pipes/highlight.pipe';
import { L10nPipe } from './pipes/l10n.pipe';
import { CookieConsentComponent } from './components/cookie-consent/cookie-consent.component';
import { BundleCardComponent } from './components/bundle-card/bundle-card.component';
import { ShopBundleCardComponent } from './components/shop-bundle-card/shop-bundle-card.component';
import { UpsellBannerComponent } from './components/upsell-banner/upsell-banner.component';

const SHARED_COMPONENTS = [
  HeaderComponent,
  FooterComponent,
  AnnouncementBarComponent,
  ProductCardComponent,
  OfferCardComponent,
  BundleCardComponent,
  ShopBundleCardComponent,
  UpsellBannerComponent,
  CartDrawerComponent,
  LoadingSpinnerComponent,
  BadgeComponent,
  ToastComponent,
  MarqueeBarComponent,
  MobileBottomNavComponent,
  FloatingWhatsappComponent,
  HighlightPipe,
  L10nPipe,
  CookieConsentComponent,
];

/**
 * SharedModule — barrel exports all shared components, pipes, and re-exports common utilities.
 * Imports NgOptimizedImage for highly optimized image rendering.
 * Re-exports TranslateModule so all feature modules get the translate pipe automatically.
 */
@NgModule({
  declarations: SHARED_COMPONENTS,
  imports: [
    CommonModule,
    RouterModule,
    ReactiveFormsModule,
    NgOptimizedImage,
    TranslateModule,
  ],
  exports: [
    ...SHARED_COMPONENTS,
    CommonModule,
    RouterModule,
    ReactiveFormsModule,
    NgOptimizedImage,
    TranslateModule,
  ],
})
export class SharedModule {}
