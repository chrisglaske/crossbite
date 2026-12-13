import { describe, expect, it } from 'vitest';
import { isUberList, isWoltList, listCardId } from '../../src/list/urls';

const W = 'https://wolt.com/de/deu/berlin';
const U = 'https://www.ubereats.com';

describe('isWoltList', () => {
  it.each([
    W,
    `${W}/`,
    `${W}/discovery`,
    `${W}/discovery/restaurants`,
    `${W}/discovery/category/burgers`,
    `${W}/search?q=burger`,
    'https://wolt.com/en/deu/berlin/discovery/restaurants',
    // real shapes seen 2026-12-13 (signed in): discovery without a city, its sections and the restaurant category
    'https://wolt.com/en/discovery',
    'https://wolt.com/en/discovery/promotions-near-you',
    'https://wolt.com/en/discovery/stores/category/restaurants?rootCategory=%7B%22slug%22%3A%22restaurants%22%7D',
    `${W}/popular-for-pizza`,
    `${W}/stores/category/restaurants`,
    // the header search box with a chosen address goes here (seen 2026-12-13)
    'https://wolt.com/de/search?q=burger&target=venues',
    'https://wolt.com/en/search?q=pizza',
  ])('accepts %s', (url) => expect(isWoltList(url)).toBe(true));

  it.each([
    `${W}/restaurant/mcdonalds-berlin-schlossstr`,
    `${W}/venue/x`,
    `${W}/restaurant/x/checkout`,
    `${W}/checkout`,
    `${W}/discovery/groceries`,
    `${W}/discovery/groceries/fruit`,
    `${W}/discovery/retail`,
    `${W}/discovery/category/retail-stores`,
    'https://wolt.com/de/deu',
    'https://wolt.com/de/me/order-history',
    'https://wolt.com/de/deu/berlin/order/abc',
    'https://wolt.com/de/deu/checkout',
    'https://wolt.com/de/deu/orders',
    `${W}/search/checkout`,
    'https://wolt.com/en/discovery/deu-nongrocery-retail',
    'https://wolt.com/en/discovery/top-grocery-picks',
    'https://wolt.com/en/discovery/stores/category/groceries',
    `${W}/newest-retail-venues`,
    `${W}/stores/category/pet-supply`,
    'https://wolt.com/en/discovery/search?q=burger',
    'https://wolt.com/de/search/checkout',
    'https://wolt.com/de/searchx',
    `${U}/de/feed`,
    'not a url',
  ])('rejects %s', (url) => expect(isWoltList(url)).toBe(false));
});

describe('isUberList', () => {
  it.each([
    `${U}/de/feed`,
    `${U}/feed`,
    `${U}/de/feed/`,
    `${U}/feed?diningMode=DELIVERY`,
    `${U}/de/search?q=pizza`,
    `${U}/category/burgers`,
    `${U}/de/category/burgers/`,
  ])('accepts %s', (url) => expect(isUberList(url)).toBe(true));

  it.each([
    `${U}/de/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A`,
    `${U}/de/checkout`,
    `${U}/orders/abc`,
    `${U}/de/orders`,
    `${U}/de/category`,
    `${U}/de/category/checkout`,
    W,
    'not a url',
  ])('rejects %s', (url) => expect(isUberList(url)).toBe(false));
});

describe('listCardId', () => {
  it('reads the Uber store uuid from a card link', () => {
    expect(listCardId('uber', `${U}/de/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A`)).toBe(
      'c8b15df2-20a5-51fe-bde0-9579301185f8',
    );
  });

  it('reads the Wolt venue slug from a card link', () => {
    expect(listCardId('wolt', `${W}/restaurant/mcdonalds-berlin-schlossstr`)).toBe('mcdonalds-berlin-schlossstr');
  });

  it('gives null for a section link with a 36-char uuid', () => {
    expect(listCardId('uber', `${U}/de/store/some-store/c8b15df2-20a5-51fe-bde0-9579301185f8`)).toBeNull();
  });

  it('wolt: only restaurant links count, not shops (/venue/)', () => {
    expect(listCardId('wolt', `${W}/venue/wolt-market-checkpoint-charlie`)).toBeNull();
  });

  it('gives null for a link to the other app', () => {
    expect(listCardId('wolt', `${U}/de/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A`)).toBeNull();
  });
});
