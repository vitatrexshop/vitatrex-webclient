import { localizeArray, localizeField } from './localize.util';

describe('localizeField & localizeArray', () => {
  it('resolves Arabic base fields and English translations.en fields', () => {
    const product = {
      name: 'فيتاتريكس مالتي فيتامين',
      description: 'مكمل غذائي للأطفال',
      translations: {
        en: {
          name: 'VitaTrex Multivitamin',
          description: 'Daily gummies for kids',
        },
      },
    };

    expect(localizeField(product, 'name', 'ar')).toBe('فيتاتريكس مالتي فيتامين');
    expect(localizeField(product, 'name', 'en')).toBe('VitaTrex Multivitamin');
    expect(localizeField(product, 'description', 'en')).toBe('Daily gummies for kids');
  });

  it('resolves sibling *En fields for activeIngredients and keyBenefits', () => {
    const ingredient = {
      name: 'فيتامين سي',
      nameEn: 'Vitamin C',
      amountOrDescription: '40 ملجم',
      amountOrDescriptionEn: '40 mg',
    };

    expect(localizeField(ingredient, 'name', 'ar')).toBe('فيتامين سي');
    expect(localizeField(ingredient, 'name', 'en')).toBe('Vitamin C');
    expect(localizeField(ingredient, 'amountOrDescription', 'en')).toBe('40 mg');
  });

  it('resolves direct { ar, en } objects and nested badge title maps', () => {
    const directMap = { ar: 'خالي من السكر', en: 'Sugar Free' };
    const badge = { title: { ar: 'طبيعي 100%', en: '100% Natural' }, iconUrl: '' };

    expect(localizeField(directMap, 'title', 'ar')).toBe('خالي من السكر');
    expect(localizeField(directMap, 'title', 'en')).toBe('Sugar Free');
    expect(localizeField(badge, 'title', 'ar')).toBe('طبيعي 100%');
    expect(localizeField(badge, 'title', 'en')).toBe('100% Natural');
  });

  it('falls back cleanly when English is missing, Arabic is blank, or entity is null', () => {
    const arOnly = { name: 'مناعة', translations: { en: { name: '   ' } } };
    const enOnly = { name: '', translations: { en: { name: 'Immune' } } };

    expect(localizeField(arOnly, 'name', 'en')).toBe('مناعة');
    expect(localizeField(enOnly, 'name', 'ar')).toBe('Immune');
    expect(localizeField(null, 'name', 'en', 'Fallback')).toBe('Fallback');
    expect(localizeField(undefined, 'name', 'ar', 'افتراضي')).toBe('افتراضي');
    expect(localizeField('Plain String', 'name', 'en')).toBe('Plain String');
  });

  it('localizeArray handles AR, index-aligned EN with partial fallback, different lengths, and empty EN', () => {
    const aligned = {
      items: ['شحن مجاني', 'جودة عالية'],
      translations: { en: { items: ['Free Shipping', '   '] } },
    };
    expect(localizeArray(aligned, 'items', 'ar')).toEqual(['شحن مجاني', 'جودة عالية']);
    expect(localizeArray(aligned, 'items', 'en')).toEqual(['Free Shipping', 'جودة عالية']);

    const diffLen = {
      benefits: ['مناعة', 'طاقة', 'تركيز'],
      translations: { en: { benefits: ['Immunity', 'Energy'] } },
    };
    expect(localizeArray(diffLen, 'benefits', 'en')).toEqual(['Immunity', 'Energy']);

    const missingEn = {
      benefits: ['مناعة'],
      translations: { en: { benefits: [] } },
    };
    expect(localizeArray(missingEn, 'benefits', 'en')).toEqual(['مناعة']);
    expect(localizeArray(null, 'benefits', 'en')).toEqual([]);
  });
});
