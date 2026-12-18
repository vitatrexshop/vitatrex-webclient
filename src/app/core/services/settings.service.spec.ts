import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from './api.service';
import { SettingsService } from './settings.service';
import { localizeArray } from '../utils/localize.util';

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
