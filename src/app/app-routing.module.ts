import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { isSiteLockedGuard, isSiteUnlockedGuard } from './core/guards/site-lock.guard';

const routes: Routes = [
  // Production-only full storefront lock (controlled via environment.prod.ts -> siteLocked)
  {
    path: '',
    pathMatch: 'full',
    canMatch: [isSiteLockedGuard],
    loadComponent: () =>
      import('./features/site-locked/site-locked.component').then(
        (m) => m.SiteLockedComponent
      ),
  },
  {
    path: '',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/home/home.module').then((m) => m.HomeModule),
  },
  {
    path: 'shop',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/shop/shop.module').then((m) => m.ShopModule),
  },
  {
    path: 'quiz',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/quiz/quiz.module').then((m) => m.QuizModule),
  },
  {
    path: 'checkout',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/checkout/checkout.module').then(
        (m) => m.CheckoutModule
      ),
  },
  {
    path: 'payment',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/payment-result/payment-result.module').then(
        (m) => m.PaymentResultModule
      ),
  },
  {
    path: 'order-success',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/order-success/order-success.module').then(
        (m) => m.OrderSuccessModule
      ),
  },
  {
    path: 'track',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/track-order/track-order.module').then(
        (m) => m.TrackOrderModule
      ),
  },
  {
    path: 'track-order',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/track-order/track-order.module').then(
        (m) => m.TrackOrderModule
      ),
  },
  {
    path: 'shipping-policy',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/shipping-policy/shipping-policy.module').then(
        (m) => m.ShippingPolicyModule
      ),
  },
  {
    path: 'return-policy',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/return-policy/return-policy.module').then(
        (m) => m.ReturnPolicyModule
      ),
  },
  {
    path: 'privacy-policy',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/privacy-policy/privacy-policy.module').then(
        (m) => m.PrivacyPolicyModule
      ),
  },
  {
    path: 'terms-and-conditions',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/terms-conditions/terms-conditions.module').then(
        (m) => m.TermsConditionsModule
      ),
  },
  {
    path: 'privacy',
    canMatch: [isSiteUnlockedGuard],
    redirectTo: 'privacy-policy',
    pathMatch: 'full',
  },
  {
    path: 'terms',
    canMatch: [isSiteUnlockedGuard],
    redirectTo: 'terms-and-conditions',
    pathMatch: 'full',
  },
  {
    path: 'terms-conditions',
    canMatch: [isSiteUnlockedGuard],
    redirectTo: 'terms-and-conditions',
    pathMatch: 'full',
  },
  {
    path: 'shipping',
    canMatch: [isSiteUnlockedGuard],
    redirectTo: 'shipping-policy',
    pathMatch: 'full',
  },
  {
    path: 'offers',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/offer-details/offer-details.module').then(
        (m) => m.OfferDetailsModule
      ),
  },
  {
    path: '404',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/not-found/not-found.module').then(
        (m) => m.NotFoundModule
      ),
  },
  // While locked on production, any URL redirects back to the locked landing page
  {
    path: '**',
    canMatch: [isSiteLockedGuard],
    redirectTo: '',
  },
  // Catch-all: render 404 Not Found page for unknown routes when unlocked
  {
    path: '**',
    canMatch: [isSiteUnlockedGuard],
    loadChildren: () =>
      import('./features/not-found/not-found.module').then(
        (m) => m.NotFoundModule
      ),
  },
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      scrollPositionRestoration: 'enabled',
      anchorScrolling: 'enabled',
      onSameUrlNavigation: 'reload',
      useHash: false,
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}
