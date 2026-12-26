import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { captureUtm, readClickIds, getAttribution, crmUtmFields } from './utm';

const FB = '?utm_source=facebook&utm_medium=cpc&utm_campaign=online&utm_content=adA&utm_term=hebrew';

function clearCookies() {
  document.cookie = 'click_fbclid=; max-age=0; path=/';
  document.cookie = 'click_gclid=; max-age=0; path=/';
}

beforeEach(() => {
  localStorage.clear();
  clearCookies();
});

describe('captureUtm (first-touch, write-once)', () => {
  it('captures all utm params + landing_url on the first campaign visit', () => {
    const out = captureUtm({ search: FB, href: 'https://assessor.ulpan.co.il/' + FB });
    expect(out).toEqual({
      utm_source: 'facebook',
      utm_medium: 'cpc',
      utm_campaign: 'online',
      utm_content: 'adA',
      utm_term: 'hebrew',
      landing_url: 'https://assessor.ulpan.co.il/' + FB,
    });
  });

  it('preserves the first-touch values when a later visit has different/no params', () => {
    captureUtm({ search: FB, href: 'https://assessor.ulpan.co.il/' + FB });
    const second = captureUtm({ search: '?utm_source=google&utm_medium=cpc', href: 'https://assessor.ulpan.co.il/x' });
    expect(second.utm_source).toBe('facebook');
    expect(second.utm_campaign).toBe('online');
  });

  it('does NOT claim the slot for an organic visit, so a later ad still wins', () => {
    const organic = captureUtm({ search: '', href: 'https://assessor.ulpan.co.il/' });
    expect(organic).toEqual({});
    const ad = captureUtm({ search: FB, href: 'https://assessor.ulpan.co.il/' + FB });
    expect(ad.utm_source).toBe('facebook');
  });
});

describe('readClickIds', () => {
  it('reads fbclid/gclid from cookies, null when absent', () => {
    expect(readClickIds()).toEqual({ fbclid: null, gclid: null });
    document.cookie = 'click_fbclid=fb123; path=/';
    document.cookie = 'click_gclid=gc456; path=/';
    expect(readClickIds()).toEqual({ fbclid: 'fb123', gclid: 'gc456' });
  });

  it('returns nulls without throwing when document.cookie access throws (sandboxed iframe)', () => {
    const original = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get() { throw new DOMException('blocked', 'SecurityError'); },
    });
    try {
      expect(() => readClickIds()).not.toThrow();
      expect(readClickIds()).toEqual({ fbclid: null, gclid: null });
    } finally {
      if (original) Object.defineProperty(document, 'cookie', original);
      else delete document.cookie;
    }
  });
});

describe('getAttribution', () => {
  it('merges first-touch utm + click ids + landing_url, all keys null-filled', () => {
    captureUtm({ search: FB, href: 'https://assessor.ulpan.co.il/' + FB });
    document.cookie = 'click_fbclid=fb123; path=/';
    const attr = getAttribution();
    expect(attr.utm_source).toBe('facebook');
    expect(attr.fbclid).toBe('fb123');
    expect(attr.gclid).toBeNull();
    expect(attr.landing_url).toBe('https://assessor.ulpan.co.il/' + FB);
    expect(Object.keys(attr).sort()).toEqual(
      ['fbclid','gclid','landing_url','utm_campaign','utm_content','utm_medium','utm_source','utm_term']
    );
  });

  it('returns all-null utm with current href as landing_url for an organic visit', () => {
    const attr = getAttribution();
    expect(attr.utm_source).toBeNull();
    expect(attr.landing_url).toBe(window.location.href);
  });
});

describe('crmUtmFields (what the lead is filed under in the CRM)', () => {
  const open = (search) => window.history.replaceState({}, '', '/' + search);
  /** A new browser window: the visit's own tags are gone, the first-touch store stays. */
  const newWindow = (search = '') => { sessionStorage.clear(); open(search); };

  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); open(''); });
  afterEach(() => { sessionStorage.clear(); localStorage.clear(); open(''); });

  it('a group link: the group is on the lead', () => {
    open('?utm_source=betar_2026&utm_campaign=betar_2026');
    expect(crmUtmFields()).toEqual({ utmSource: 'betar_2026', utmCampaign: 'betar_2026' });
  });

  it('an ad: every tag it carried, and it survives losing the query', () => {
    open('?utm_source=meta&utm_medium=paid&utm_campaign=genie&utm_content=ad1&utm_term=t');
    captureUtm(); crmUtmFields();
    open('');
    expect(crmUtmFields()).toEqual({ utmSource: 'meta', utmMedium: 'paid', utmCampaign: 'genie', utmContent: 'ad1', utmTerm: 't' });
  });

  it('came by an ad once, takes the test from a group link: the group wins, with nothing of the ad mixed in', () => {
    open('?utm_source=meta&utm_medium=paid&utm_campaign=genie');
    captureUtm();
    newWindow('?utm_source=betar_2026&utm_campaign=betar_2026');
    captureUtm();
    expect(crmUtmFields()).toEqual({ utmSource: 'betar_2026', utmCampaign: 'betar_2026' });
  });

  it('comes back with no tags: the first visit counts', () => {
    open('?utm_source=meta&utm_campaign=genie');
    captureUtm();
    newWindow();
    expect(crmUtmFields()).toEqual({ utmSource: 'meta', utmCampaign: 'genie' });
  });

  it('no tags at all: nothing is sent, not even empty keys', () => {
    expect(crmUtmFields()).toEqual({});
  });

  it("a tag Meta did not fill in is dropped, and alone it does not hide the first visit's", () => {
    open('?utm_source=meta&utm_campaign={{campaign.name}}');
    expect(crmUtmFields()).toEqual({ utmSource: 'meta' });
    localStorage.clear();
    open('?utm_source=meta&utm_campaign=genie');
    captureUtm();
    newWindow('?utm_campaign={{campaign.name}}');
    expect(crmUtmFields()).toEqual({ utmSource: 'meta', utmCampaign: 'genie' });
  });
});
