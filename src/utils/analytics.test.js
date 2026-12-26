import { describe, it, expect, beforeEach, vi } from 'vitest';
import { isQualifiedAssessment, trackAssessmentCompleted, trackQualifiedAssessment } from './analytics';

describe('trackAssessmentCompleted', () => {
  beforeEach(() => {
    window.dataLayer = [];
    delete window.gtag;
    delete window.fbq;
    document.cookie = 'click_gclid=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    document.cookie = 'click_fbclid=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('pushes the GTM assessment_completed event with the level', () => {
    trackAssessmentCompleted('Gimmel (B1.1)');
    const pushed = window.dataLayer.find((e) => e.event === 'assessment_completed');
    expect(pushed).toMatchObject({
      event: 'assessment_completed',
      assessment_level: 'Gimmel (B1.1)',
    });
  });

  it('includes gclid from the click cookie when present', () => {
    document.cookie = 'click_gclid=g123; path=/';
    trackAssessmentCompleted('Bet (A2.1)');
    const pushed = window.dataLayer.find((e) => e.event === 'assessment_completed');
    expect(pushed.gclid).toBe('g123');
  });

  it('creates dataLayer if the GTM snippet has not defined it yet', () => {
    delete window.dataLayer;
    trackAssessmentCompleted('Aleph (A1.1)');
    expect(window.dataLayer.some((e) => e.event === 'assessment_completed')).toBe(true);
  });
});

describe('QualifiedAssessment (the Meta campaign goal)', () => {
  const profile = { email: 'someone@example.com', phone: '+33612345678' };
  const results = { recommendedLevel: 'Bet (A2.1)', beyondMaxLevel: false, totalAsked: 6 };

  beforeEach(() => {
    window.fbq = vi.fn();
  });

  it('a learner who answered questions and left a phone counts, once, with the level only', () => {
    trackQualifiedAssessment(profile, results);
    expect(window.fbq.mock.calls).toEqual([['trackCustom', 'QualifiedAssessment', { recommended_level: 'Bet (A2.1)' }]]);
  });

  it.each([
    ['no phone', { ...profile, phone: '' }, results],
    ['a blank phone', { ...profile, phone: '   ' }, results],
    ['no profile', undefined, results],
    ['no question was asked (says they know no Hebrew)', profile, { ...results, recommendedLevel: 'Aleph (A1.1)', totalAsked: 0 }],
    ['above our top level: a fluent speaker', profile, { ...results, recommendedLevel: 'Dalet (B2.1)', beyondMaxLevel: true }],
    ['Dalet', profile, { ...results, recommendedLevel: 'Dalet (B2.1)' }],
    ['no level', profile, { ...results, recommendedLevel: undefined }],
    ['no results', profile, undefined],
  ])('does not count: %s', (_why, p, r) => {
    expect(isQualifiedAssessment(p, r)).toBe(false);
    trackQualifiedAssessment(p, r);
    expect(window.fbq).not.toHaveBeenCalled();
  });

  it('without the pixel (blocked) nothing breaks', () => {
    delete window.fbq;
    expect(() => trackQualifiedAssessment(profile, results)).not.toThrow();
  });
});
