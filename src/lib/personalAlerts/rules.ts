// Pure rules for the personal-alerts cron: when each kind of alert may go out,
// and which one wins. Carried over from the app's old on-open scan.

import type { AlertCategory, CosmicAlert } from './generator';

export type Slot = 'cosmic' | 'event' | 'friend';

/** Local-hour windows (first and last hour inclusive). Spread through the day so
 *  a member never gets all three at once; three hours wide to absorb backlog. */
export const SLOT_HOURS: Record<Slot, [number, number]> = {
  cosmic: [9, 11],
  event: [12, 14],
  friend: [17, 19],
};

export function slotForHour(hour: number): Slot | null {
  for (const slot of Object.keys(SLOT_HOURS) as Slot[]) {
    const [from, to] = SLOT_HOURS[slot];
    if (hour >= from && hour <= to) return slot;
  }
  return null;
}

/** Local date (YYYY-MM-DD) and hour (0-23) in an IANA zone; null if invalid. */
export function localTime(now: Date, timeZone: string): { date: string; hour: number } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24 };
  } catch {
    return null;
  }
}

/** Fixed-offset zone estimated from longitude, for members with no known zone.
 *  Etc/GMT signs are inverted by definition: Etc/GMT+5 means UTC-5. */
export function zoneFromLongitude(longitude: number | null | undefined): string {
  const offset = Math.max(-12, Math.min(12, Math.round((longitude ?? 0) / 15)));
  if (offset === 0) return 'UTC';
  return `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
}

export const DEFAULT_COSMIC_PREFS = {
  enabled: true,
  major_transit_alerts: true,
  moon_alerts: true,
  mercury_retrograde_alerts: false,
  relationship_alerts: false,
  money_alerts: false,
  career_alerts: false,
  healing_alerts: false,
  tone: 'direct' as 'gentle' | 'direct' | 'intense',
  frequency: 'essential' as 'essential' | 'important' | 'all',
};

export type CosmicPrefs = typeof DEFAULT_COSMIC_PREFS;

const TRANSIT_COOLDOWN_DAYS: Record<string, number> = {
  Pluto: 30, Neptune: 30, Uranus: 30, Saturn: 21, Jupiter: 14, Mars: 5, Venus: 4,
};

function isCategoryEnabled(category: AlertCategory, prefs: CosmicPrefs): boolean {
  switch (category) {
    case 'love': return prefs.relationship_alerts;
    case 'money': return prefs.money_alerts;
    case 'career': return prefs.career_alerts;
    case 'healing': return prefs.healing_alerts;
    case 'communication': return prefs.mercury_retrograde_alerts;
    case 'identity':
    case 'spiritual':
    case 'general':
      return prefs.major_transit_alerts;
    default:
      return true;
  }
}

/**
 * What an alert is "about", for the cooldown, or null if it never repeats.
 * A Saturn return comes from two scans and lasts months, so both share one key.
 */
export function cooldownFor(alert: CosmicAlert): { key: string; days: number } | null {
  if (alert.event_type.startsWith('saturn_return')) {
    return { key: 'saturn_return', days: TRANSIT_COOLDOWN_DAYS.Saturn };
  }
  const transit: string | undefined = alert.metadata?.transit_planet;
  const key: string | undefined = alert.metadata?.dedupKey;
  return transit && key ? { key, days: TRANSIT_COOLDOWN_DAYS[transit] ?? 7 } : null;
}

export interface AlertHistory {
  /** alert id -> epoch ms */
  delivered: Record<string, number>;
  /** cooldown key (usually planet_natal_aspect) -> epoch ms */
  transitLast: Record<string, number>;
}

/**
 * The one alert to send today, or null. `alerts` must already be sorted by
 * importance. Only alerts that peak today qualify: the alert goes out on the day
 * it is about, not days ahead.
 */
export function pickCosmicAlert(
  alerts: CosmicAlert[], prefs: CosmicPrefs, history: AlertHistory, now: Date,
): CosmicAlert | null {
  const today = now.toISOString().slice(0, 10);
  for (const alert of alerts) {
    if ((alert.peak_time || '').slice(0, 10) !== today) continue;
    if (history.delivered[alert.id]) continue;
    const cooldown = cooldownFor(alert);
    if (cooldown && history.transitLast[cooldown.key]
        && now.getTime() - history.transitLast[cooldown.key] < cooldown.days * 86400000) {
      continue;
    }
    const isMajorTransit = !!alert.metadata?.transit_planet && prefs.major_transit_alerts && alert.importance_score >= 7;
    if (!isMajorTransit && !isCategoryEnabled(alert.category, prefs)) continue;
    if (!prefs.moon_alerts && ['full_moon_house', 'new_moon_house'].includes(alert.event_type)) continue;
    return alert;
  }
  return null;
}

/** Drops entries older than `days` so the stored history stays small. */
export function prune(map: Record<string, number>, days: number, now: Date): Record<string, number> {
  const cutoff = now.getTime() - days * 86400000;
  return Object.fromEntries(Object.entries(map).filter(([, at]) => at >= cutoff));
}
