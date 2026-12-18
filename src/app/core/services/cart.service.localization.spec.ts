import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Offer } from '../models/offer.model';
import { Product } from '../models/product.model';
import { AnalyticsService } from './analytics.service';
import { CartService } from './cart.service';
import { SettingsService } from './settings.service';
import { localizeField } from '../utils/localize.util';

describe('CartService bilingual metadata preservation', () => {
  let cartService: CartService;

  const mockProductA: Product = {
    _id: 'p1',
    name: 'فيتاتريكس مالتي فيتامين',
    slug: 'multivitamin',
    category: 'c1',
    description: 'وصف',
    benefits: [],
    translations: { en: { name: 'VitaTrex Multivitamin', description: 'Desc' } },
    isBestSeller: false,
    isFeatured: false,
    image: 'https://cdn.vitatrex.com/multi.png',
    isActive: true,
    variants: [
      { _id: 'v1', count: 120, price: 399, originalPrice: 470, discountPercentage: 15, stock: 20 },
      { _id: 'v2', count: 60, price: 249, originalPrice: null, discountPercentage: 0, stock: 20 },
    ],
    createdAt: '',
    updatedAt: '',
  };

  beforeEach(() => {
    localStorage.removeItem('vitatrix_cart');
    TestBed.configureTestingModule({
      providers: [
        CartService,
        {
          provide: AnalyticsService,
          useValue: {
            trackAddToCart: jasmine.createSpy('trackAddToCart'),
            trackRemoveFromCart: jasmine.createSpy('trackRemoveFromCart'),
          },
        },
        {
          provide: SettingsService,
          useValue: {
            getStoreSettings: () =>
              of({
                shippingFee: 50,
                freeShippingThreshold: 1000,
                autoOffer: { enabled: false, discountPercentage: 0, minItemsRequired: 2 },
              }),
          },
        },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: any) =>
              params?.count ? `${params.count} pcs` : key,
          },
        },
      ],
    });

    cartService = TestBed.inject(CartService);
    cartService.clearCart();
  });

  afterEach(() => {
    localStorage.removeItem('vitatrix_cart');
  });

  it('preserves translations.en on syntheticProduct when adding a bundle to cart', () => {
    cartService.addBundleToCart(
      {
        _id: 'b1',
        title: 'اصنع باقتك بنفسك',
        slug: 'build-your-bundle',
        description: 'اختر منتجين وهدية',
        bundlePrice: 799,
        originalPrice: 1100,
        discountPercentage: 27,
        image: 'https://cdn.vitatrex.com/bundle.png',
        translations: {
          en: {
            title: 'Build Your Bundle',
            description: 'Pick 2 + 1 Free Gift',
          },
        },
      },
      [mockProductA, mockProductA],
      mockProductA
    );

    let items: any[] = [];
    cartService.cartItems$.subscribe((list) => (items = list)).unsubscribe();

    expect(items.length).toBe(1);
    expect(items[0].isBundle).toBeTrue();
    expect(localizeField(items[0].product, 'name', 'ar')).toBe('اصنع باقتك بنفسك');
    expect(localizeField(items[0].product, 'name', 'en')).toBe('Build Your Bundle');
    expect(localizeField(items[0].bundleMeta.giftProduct, 'name', 'en')).toBe('VitaTrex Multivitamin');
  });

  it('preserves translations.en on syntheticProduct when adding an offer to cart', () => {
    const offer: Offer = {
      _id: 'o1',
      title: 'عرض المناعة',
      slug: 'immunity-offer',
      description: 'عرض خاص',
      image: 'https://cdn.vitatrex.com/offer.png',
      badgeText: null,
      startDate: null,
      endDate: null,
      items: [{ product: mockProductA, variantCount: 120, quantity: 2 }],
      originalPrice: 800,
      offerPrice: 650,
      discountPercentage: 19,
      isActive: true,
      translations: {
        en: {
          title: 'Immunity Offer',
          description: 'Special immunity deal',
        },
      },
      createdAt: '',
      updatedAt: '',
    };

    cartService.addOfferToCart(offer);

    let items: any[] = [];
    cartService.cartItems$.subscribe((list) => (items = list)).unsubscribe();

    expect(items.length).toBe(1);
    expect(items[0].isOffer).toBeTrue();
    expect(localizeField(items[0].product, 'name', 'ar')).toBe('عرض المناعة');
    expect(localizeField(items[0].product, 'name', 'en')).toBe('Immunity Offer');
  });
});
