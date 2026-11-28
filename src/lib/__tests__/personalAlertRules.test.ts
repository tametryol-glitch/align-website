import { describe, expect, test } from 'vitest';
import { DEFAULT_COSMIC_PREFS, localTime, pickCosmicAlert, slotForHour, zoneFromLongitude } from '../personalAlerts/rules';

const now = new Date('2026-11-28T15:00:00Z');
const alert = (over: any = {}) => ({
  id: 'a', event_type: 'transit_square_natal', category: 'identity', importance_score: 8,
  peak_time: now.toISOString(), metadata: { transit_planet: 'Saturn', dedupKey: 'Saturn_Sun_square' }, ...over,
});
const empty = { delivered: {}, transitLast: {} };

describe('personal alert rules', () => {
  test('three separate local-time slots', () => {
    expect([8, 9, 11, 12, 15, 17, 20].map(slotForHour)).toEqual([null, 'cosmic', 'cosmic', 'event', null, 'friend', null]);
  });

  test('estimates a zone from longitude', () => {
    expect(localTime(now, zoneFromLongitude(-77))!.hour).toBe(10);
    expect(zoneFromLongitude(0)).toBe('UTC');
  });

  test('only an alert that peaks today is sent', () => {
    const later = alert({ peak_time: '2026-11-30T15:00:00Z' });
    expect(pickCosmicAlert([later] as any, DEFAULT_COSMIC_PREFS, empty, now)).toBeNull();
    expect(pickCosmicAlert([alert()] as any, DEFAULT_COSMIC_PREFS, empty, now)?.id).toBe('a');
  });

  test('delivered and cooling-down transits give way to the next one', () => {
    const next = alert({ id: 'b', metadata: { transit_planet: 'Jupiter', dedupKey: 'Jupiter_Moon_trine' } });
    const history = { delivered: {}, transitLast: { Saturn_Sun_square: now.getTime() - 5 * 86400000 } };
    expect(pickCosmicAlert([alert(), next] as any, DEFAULT_COSMIC_PREFS, history, now)?.id).toBe('b');
    expect(pickCosmicAlert([alert()] as any, DEFAULT_COSMIC_PREFS, { delivered: { a: 1 }, transitLast: {} }, now)).toBeNull();
  });

  test('moon alerts can be switched off', () => {
    const moon = alert({ event_type: 'full_moon_house', metadata: {} });
    expect(pickCosmicAlert([moon] as any, { ...DEFAULT_COSMIC_PREFS, moon_alerts: false }, empty, now)).toBeNull();
  });
});
