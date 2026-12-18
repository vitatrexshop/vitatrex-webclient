import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from './api.service';
import { BundleService } from './bundle.service';
import { OfferService } from './offer.service';
import { PromotionService } from './promotion.service';
import { SettingsService } from './settings.service';
import { localizeArray, localizeField } from '../utils/localize.util';

describe('SettingsService marquee bilingual forwarding', () => {
  let service: SettingsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SettingsService,
        {
          provide: ApiService,
          useValue: {
            get: () =>
              of({
                success: true,
                data: {
                  isEnabled: true,
                  items: ['خصومات حصرية', 'شحن مجاني'],
                  translations: {
                    en: {
                      items: ['Exclusive Offers', 'Free Shipping'],
                    },
                  },
                },
              }),
          },
        },
      ],
    });
    service = TestBed.inject(SettingsService);
  });

  it('preserves translations.en.items on getMarqueeSettings() so AnnouncementBar localizes to EN', (done) => {
    service.getMarqueeSettings().subscribe((marquee) => {
      expect(marquee.isEnabled).toBeTrue();
      expect(marquee.items).toEqual(['خصومات حصرية', 'شحن مجاني']);
      expect(marquee.translations?.en?.items).toEqual(['Exclusive Offers', 'Free Shipping']);
      expect(localizeArray(marquee, 'items', 'en')).toEqual(['Exclusive Offers', 'Free Shipping']);
      expect(localizeArray(marquee, 'items', 'ar')).toEqual(['خصومات حصرية', 'شحن مجاني']);
      done();
    });
  });
});

describe('PromotionService bilingual forwarding', () => {
  let promotionService: PromotionService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        PromotionService,
        { provide: ApiService, useValue: { get: () => of({ data: [] }) } },
        { provide: OfferService, useValue: { getOffers: () => of([]) } },
        { provide: BundleService, useValue: { getBundles: () => of([]) } },
      ],
    });
    promotionService = TestBed.inject(PromotionService);
  });

  it('preserves translations.en on both normalized offers and normalized bundles', () => {
    const offer = promotionService.normalizePromotion({
      _id: 'o1',
      type: 'offer',
      title: 'باقة العائلة الكاملة',
      description: 'كل المنتجات في باقة واحدة',
      badgeText: 'وفر 35%',
      originalPrice: 1550,
      offerPrice: 999,
      translations: {
        en: {
          title: 'Complete Family Pack',
          description: 'All products in one pack',
          badgeText: 'Save 35%',
        },
      },
    });
    expect(localizeField(offer, 'title', 'en')).toBe('Complete Family Pack');
    expect(localizeField(offer, 'badgeText', 'en')).toBe('Save 35%');

    const bundle = promotionService.normalizePromotion({
      _id: 'b1',
      type: 'bundle',
      title: 'اختاري باقتك بنفسك',
      description: 'اختر منتجين وهدية',
      badgeText: 'الأكثر طلباً',
      originalPrice: 1100,
      bundlePrice: 799,
      paidProducts: [{ _id: 'p1' }],
      giftProducts: [{ _id: 'p2' }],
      translations: {
        en: {
          title: 'Build Your Own Bundle',
          description: 'Pick 2 + 1 Free Gift',
          badgeText: 'Most Popular',
        },
      },
    });
    expect(localizeField(bundle, 'title', 'en')).toBe('Build Your Own Bundle');
    expect(localizeField(bundle, 'badgeText', 'en')).toBe('Most Popular');
  });
});
