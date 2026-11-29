// SERVER COPY of align-app/src/services/cosmicEventGenerator.ts. The app uses its
// copy for the in-app list, so keep the two in step or alert ids stop matching.

/**
 * Cosmic Event Generator — Personalized Astrology Alert Engine
 *
 * Generates user-specific cosmic events by comparing real-time transits
 * against the user's natal chart. This is NOT generic horoscope content —
 * every alert is calculated from actual planetary positions and the user's
 * birth chart.
 *
 * Reuses existing engines:
 *   - cosmicEventsService.ts (moon phases, retrogrades, eclipses)
 *   - transitCalc.ts (planet positions, aspect detection)
 *   - natalCalc.ts (natal chart data)
 *   - chartStore (cached birth/natal data)
 */

import { getUpcomingEvents, getActiveRetrogrades } from '../cosmicEvents';
import { transitLongitude } from './positions';

// ═══════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════

export interface CosmicAlert {
  id: string;
  user_id: string;
  event_type: CosmicAlertType;
  category: AlertCategory;
  importance_score: number; // 1-10
  start_time: string;      // ISO
  peak_time: string;       // ISO
  end_time: string;        // ISO
  title: string;
  short_body: string;
  long_body?: string;
  action_advice?: string;
  deep_link_target: string;
  delivered: boolean;
  delivered_at?: string;
  is_read: boolean;
  status: 'pending' | 'active' | 'delivered' | 'expired';
  metadata: Record<string, any>;
}

export type CosmicAlertType =
  | 'saturn_return_peak'
  | 'saturn_return_approaching'
  | 'full_moon_house'
  | 'new_moon_house'
  | 'mercury_retrograde_start'
  | 'mercury_retrograde_end'
  | 'mercury_post_shadow_end'
  | 'eclipse_hit'
  | 'exact_major_transit'
  | 'jupiter_opportunity'
  | 'venus_love_window'
  | 'mars_caution_window'
  | 'relationship_window'
  | 'money_window'
  | 'career_window'
  | 'retrograde_station'
  | 'planet_enters_house'
  | 'transit_conjunction_natal'
  | 'transit_opposition_natal'
  | 'transit_square_natal'
  | 'transit_trine_natal';

export type AlertCategory =
  | 'love'
  | 'career'
  | 'money'
  | 'identity'
  | 'healing'
  | 'spiritual'
  | 'communication'
  | 'general';

export type AlertFrequency = 'essential' | 'important' | 'all';
export type AlertTone = 'gentle' | 'direct' | 'intense';

// ═══════════════════════════════════════════════════════════════════
// Astronomical Helpers (reused from cosmicEventsService pattern)
// ═══════════════════════════════════════════════════════════════════

const SIGN_NAMES = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
];

function getLongitudeSign(longitude: number): string {
  const idx = Math.floor(((longitude % 360) + 360) % 360 / 30);
  return SIGN_NAMES[idx];
}

function getDegreeInSign(longitude: number): number {
  return ((longitude % 360) + 360) % 360 % 30;
}

// Average degrees per day, used only to size the timing window.
const DAILY_MOTION: Record<string, number> = {
  Venus: 1.2, Mars: 0.524, Jupiter: 0.0831, Saturn: 0.0335,
  Uranus: 0.0117, Neptune: 0.006, Pluto: 0.004,
};

function getHouseForLongitude(longitude: number, ascLongitude: number): number {
  // Whole Sign houses: house 1 starts at asc sign's 0°
  const ascSignStart = Math.floor(ascLongitude / 30) * 30;
  const diff = ((longitude - ascSignStart) % 360 + 360) % 360;
  return Math.floor(diff / 30) + 1;
}

// ═══════════════════════════════════════════════════════════════════
// Aspect Detection
// ═══════════════════════════════════════════════════════════════════

interface AspectHit {
  type: string;
  orb: number;
  exact: boolean;
}

const ASPECT_DEFS = [
  { name: 'conjunction', angle: 0, orb: 8 },
  { name: 'opposition', angle: 180, orb: 8 },
  { name: 'square', angle: 90, orb: 7 },
  { name: 'trine', angle: 120, orb: 7 },
  { name: 'sextile', angle: 60, orb: 5 },
];

function findAspect(transitLon: number, natalLon: number): AspectHit | null {
  const diff = Math.abs(((transitLon - natalLon) % 360 + 360) % 360);
  const angle = diff > 180 ? 360 - diff : diff;

  for (const asp of ASPECT_DEFS) {
    const orb = Math.abs(angle - asp.angle);
    if (orb <= asp.orb) {
      return { type: asp.name, orb, exact: orb < 1.0 };
    }
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════
// Priority Scoring
// ═══════════════════════════════════════════════════════════════════

const PLANET_WEIGHT: Record<string, number> = {
  Sun: 10, Moon: 9, Mercury: 5, Venus: 6, Mars: 7,
  Jupiter: 8, Saturn: 9, Uranus: 7, Neptune: 6, Pluto: 8,
  Ascendant: 10, MC: 9, 'North Node': 7, Chiron: 6,
};

const ASPECT_WEIGHT: Record<string, number> = {
  conjunction: 10, opposition: 8, square: 7, trine: 6, sextile: 5,
};

const NATAL_POINT_IMPORTANCE: Record<string, number> = {
  Sun: 10, Moon: 9, Ascendant: 10, MC: 9,
  Venus: 7, Mars: 7, Jupiter: 6, Saturn: 8,
  'North Node': 7, Chiron: 6, Mercury: 5,
  Uranus: 5, Neptune: 5, Pluto: 7,
};

function calculateImportance(
  transitPlanet: string,
  natalPoint: string,
  aspectType: string,
  orb: number,
  isAngle: boolean,
  isLuminary: boolean,
): number {
  let score = 0;

  // Planet weight
  score += (PLANET_WEIGHT[transitPlanet] || 5);
  score += (NATAL_POINT_IMPORTANCE[natalPoint] || 5);

  // Aspect weight
  score += (ASPECT_WEIGHT[aspectType] || 3);

  // Exactness bonus (tighter orb = higher score)
  const exactBonus = Math.max(0, 3 - orb) * 2; // 0-6 bonus
  score += exactBonus;

  // Angle/luminary bonuses
  if (isAngle) score += 3;
  if (isLuminary) score += 2;

  // Normalize to 1-10 scale
  return Math.min(10, Math.max(1, Math.round(score / 4)));
}

function getMinScoreForFrequency(frequency: AlertFrequency): number {
  switch (frequency) {
    case 'essential': return 7;
    case 'important': return 5;
    case 'all': return 1;
  }
}

// ═══════════════════════════════════════════════════════════════════
// Category Detection
// ═══════════════════════════════════════════════════════════════════

function categorizeAlert(
  natalHouse: number,
  transitPlanet: string,
  natalPoint: string,
): AlertCategory {
  // House-based categorization
  if ([5, 7, 8].includes(natalHouse)) {
    if (['Venus', 'Mars', 'Moon'].includes(transitPlanet)) return 'love';
    return 'love';
  }
  if ([2, 8].includes(natalHouse)) return 'money';
  if ([6, 10].includes(natalHouse)) return 'career';
  if ([1].includes(natalHouse)) return 'identity';
  if ([9, 12].includes(natalHouse)) return 'spiritual';
  if ([3].includes(natalHouse)) return 'communication';
  if ([4, 6].includes(natalHouse) && ['Chiron', 'Neptune', 'Pluto'].includes(transitPlanet)) return 'healing';

  // Planet-based fallback
  if (['Venus'].includes(transitPlanet)) return 'love';
  if (['Jupiter', 'Saturn'].includes(transitPlanet)) return 'career';
  if (['Pluto', 'Neptune', 'Chiron'].includes(transitPlanet)) return 'healing';

  return 'general';
}

// ═══════════════════════════════════════════════════════════════════
// Deep Link Targets
// ═══════════════════════════════════════════════════════════════════

function getDeepLinkTarget(eventType: CosmicAlertType, category: AlertCategory): string {
  switch (eventType) {
    case 'full_moon_house':
    case 'new_moon_house':
    case 'eclipse_hit':
      return '/readings/transits';
    case 'saturn_return_peak':
    case 'saturn_return_approaching':
    case 'exact_major_transit':
    case 'transit_conjunction_natal':
    case 'transit_opposition_natal':
    case 'transit_square_natal':
    case 'transit_trine_natal':
      return '/readings/transits';
    case 'mercury_retrograde_start':
    case 'mercury_retrograde_end':
    case 'mercury_post_shadow_end':
    case 'retrograde_station':
      return '/readings/transits';
    case 'jupiter_opportunity':
    case 'venus_love_window':
    case 'mars_caution_window':
    case 'planet_enters_house':
      return '/readings/transits';
    case 'career_window':
      return '/readings/transits';
    case 'money_window':
      return '/readings/transits';
    case 'relationship_window':
      return '/readings/transits';
    default:
      return '/social/cosmic-alerts';
  }
}

// ═══════════════════════════════════════════════════════════════════
// Main Generator — Scans for personalized cosmic events
// ═══════════════════════════════════════════════════════════════════

/**
 * Generate personalized cosmic alerts for the current user.
 * Scans upcoming transits against the natal chart and creates
 * prioritized, categorized alerts.
 *
 * @param daysAhead - How many days to scan ahead (default 7)
 * @param frequency - Minimum importance filter
 * @returns Array of CosmicAlert sorted by importance
 */
export function generateCosmicAlerts(
  natalPlanets: any[],
  userId: string,
  daysAhead: number = 7,
  frequency: AlertFrequency = 'important',
): CosmicAlert[] {
  if (!natalPlanets?.length) return [];

  const alerts: CosmicAlert[] = [];
  const now = new Date();
  const minScore = getMinScoreForFrequency(frequency);

  const ascPlanet = natalPlanets.find((p: any) => p.name === 'Ascendant');
  const ascLon = ascPlanet?.longitude || 0;

  // --- 1. TRANSIT-TO-NATAL ASPECTS ---
  // Scan outer + social planets transiting over natal points.
  // For each unique transit-natal-aspect combo, find the day with the tightest orb
  // (closest to exact) so that different alerts show different peak dates.
  const transitPlanets = ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Mars', 'Venus'];
  const natalTargets = natalPlanets.filter((p: any) =>
    ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn',
     'Ascendant', 'MC', 'North Node', 'Chiron', 'Pluto'].includes(p.name)
  );

  // Phase 1: Collect the best (tightest orb) hit for each unique transit combo
  const bestHits = new Map<string, {
    tPlanet: string; natalP: any; aspect: AspectHit;
    scanDate: Date; dayOffset: number; transitLon: number;
  }>();

  // The scan starts yesterday so that a transit already moving away has its
  // closest day in the past instead of appearing to peak today.
  for (let dayOffset = -1; dayOffset <= daysAhead; dayOffset++) {
    const scanDate = new Date(now.getTime() + dayOffset * 86400000);

    for (const tPlanet of transitPlanets) {
      const transitLon = transitLongitude(tPlanet, scanDate);

      for (const natalP of natalTargets) {
        const natalLon = natalP.longitude;
        if (natalLon === undefined) continue;

        const aspect = findAspect(transitLon, natalLon);
        if (!aspect) continue;

        const dedupKey = `${tPlanet}_${natalP.name}_${aspect.type}`;
        const existing = bestHits.get(dedupKey);

        // Keep the hit with the smallest orb (closest to exact)
        if (!existing || aspect.orb < existing.aspect.orb) {
          bestHits.set(dedupKey, {
            tPlanet, natalP, aspect,
            scanDate: new Date(scanDate.getTime()), dayOffset, transitLon,
          });
        }
      }
    }
  }

  // Phase 2: Build alerts from the best hits
  for (const [dedupKey, hit] of Array.from(bestHits)) {
    const { tPlanet, natalP, aspect, scanDate, dayOffset, transitLon } = hit;
    const natalLon = natalP.longitude;

    const isAngle = ['Ascendant', 'MC'].includes(natalP.name);
    const isLuminary = ['Sun', 'Moon'].includes(natalP.name);
    const natalHouse = natalP.house || getHouseForLongitude(natalLon, ascLon);

    const score = calculateImportance(
      tPlanet, natalP.name, aspect.type, aspect.orb, isAngle, isLuminary,
    );

    if (score < minScore) continue;

    const category = categorizeAlert(natalHouse, tPlanet, natalP.name);
    const eventType = getTransitEventType(tPlanet, natalP.name, aspect.type, score);

    // Calculate timing window based on planet speed
    const dailyMotion = DAILY_MOTION[tPlanet] || 1;
    // Slower planets get wider windows (orb / daily motion = days to cross orb)
    const windowDays = Math.max(1, Math.min(7, Math.round(aspect.orb / dailyMotion) + 1));

    const peakDate = scanDate.toISOString();
    const startDate = new Date(scanDate.getTime() - windowDays * 86400000).toISOString();
    const endDate = new Date(scanDate.getTime() + windowDays * 86400000).toISOString();

    alerts.push({
      id: `cosmic_${dedupKey}_${scanDate.toISOString().split('T')[0]}`,
      user_id: userId,
      event_type: eventType,
      category,
      importance_score: score,
      start_time: startDate,
      peak_time: peakDate,
      end_time: endDate,
      title: '', // filled by copy service
      short_body: '',
      deep_link_target: getDeepLinkTarget(eventType, category),
      delivered: false,
      is_read: false,
      status: dayOffset <= 0 ? 'active' : 'pending',
      metadata: {
        dedupKey,
        transit_planet: tPlanet,
        natal_point: natalP.name,
        aspect_type: aspect.type,
        orb: aspect.orb,
        exact: aspect.exact,
        transit_sign: getLongitudeSign(transitLon),
        transit_degree: Math.round(getDegreeInSign(transitLon)),
        natal_sign: natalP.sign || getLongitudeSign(natalLon),
        natal_degree: Math.round(natalP.degree || getDegreeInSign(natalLon)),
        natal_house: natalHouse,
        category,
      },
    });
  }

  // --- 2. MOON IN USER'S HOUSES (Full Moon / New Moon) ---
  for (let dayOffset = 0; dayOffset <= daysAhead; dayOffset++) {
    const scanDate = new Date(now.getTime() + dayOffset * 86400000);
    const sunLon = transitLongitude('Sun', scanDate);
    const moonLon = transitLongitude('Moon', scanDate);
    const elongation = ((moonLon - sunLon) % 360 + 360) % 360;

    // Full Moon (within 6°)
    if (Math.abs(elongation - 180) < 6) {
      const moonHouse = getHouseForLongitude(moonLon, ascLon);
      const moonSign = getLongitudeSign(moonLon);
      const isExact = Math.abs(elongation - 180) < 3;

      alerts.push({
        id: `fullmoon_h${moonHouse}_${scanDate.toISOString().split('T')[0]}`,
        user_id: userId,
        event_type: 'full_moon_house',
        category: categorizeAlert(moonHouse, 'Moon', 'Moon'),
        importance_score: isExact ? 8 : 6,
        start_time: scanDate.toISOString(),
        peak_time: scanDate.toISOString(),
        end_time: new Date(scanDate.getTime() + 86400000).toISOString(),
        title: '',
        short_body: '',
        deep_link_target: '/readings/transits',
        delivered: false,
        is_read: false,
        status: dayOffset <= 0 ? 'active' : 'pending',
        metadata: {
          dedupKey: `fullmoon_h${moonHouse}_${scanDate.toISOString().split('T')[0]}`,
          moon_sign: moonSign,
          moon_house: moonHouse,
          is_exact: isExact,
          elongation,
        },
      });
    }

    // New Moon (within 6°)
    if (elongation < 6 || elongation > 354) {
      const moonHouse = getHouseForLongitude(moonLon, ascLon);
      const moonSign = getLongitudeSign(moonLon);
      const isExact = elongation < 3 || elongation > 357;

      if (!alerts.some(a => a.metadata?.dedupKey === `newmoon_h${moonHouse}_${scanDate.toISOString().split('T')[0]}`)) {
        alerts.push({
          id: `newmoon_h${moonHouse}_${scanDate.toISOString().split('T')[0]}`,
          user_id: userId,
          event_type: 'new_moon_house',
          category: categorizeAlert(moonHouse, 'Moon', 'Moon'),
          importance_score: isExact ? 7 : 5,
          start_time: scanDate.toISOString(),
          peak_time: scanDate.toISOString(),
          end_time: new Date(scanDate.getTime() + 86400000).toISOString(),
          title: '',
          short_body: '',
          deep_link_target: '/readings/transits',
          delivered: false,
          is_read: false,
          status: dayOffset <= 0 ? 'active' : 'pending',
          metadata: {
            dedupKey: `newmoon_h${moonHouse}_${scanDate.toISOString().split('T')[0]}`,
            moon_sign: moonSign,
            moon_house: moonHouse,
            is_exact: isExact,
          },
        });
      }
    }
  }

  // --- 3. ECLIPSES HITTING NATAL POINTS ---
  const upcomingEvents = getUpcomingEvents(daysAhead);
  for (const event of upcomingEvents) {
    if (event.type === 'solar_eclipse' || event.type === 'lunar_eclipse') {
      const eclipseSign = event.sign;
      if (!eclipseSign) continue;

      // Check if eclipse sign contains a natal planet
      const natalInSign = natalPlanets.filter((p: any) => p.sign === eclipseSign);
      for (const np of natalInSign) {
        const house = np.house || 1;
        const score = ['Sun', 'Moon', 'Ascendant', 'MC'].includes(np.name) ? 10 : 7;
        const dedupKey = `eclipse_${np.name}_${event.date}`;

        if (!alerts.some(a => a.metadata?.dedupKey === dedupKey)) {
          alerts.push({
            id: dedupKey,
            user_id: userId,
            event_type: 'eclipse_hit',
            category: categorizeAlert(house, 'Moon', np.name),
            importance_score: score,
            start_time: new Date(event.date).toISOString(),
            peak_time: new Date(event.date).toISOString(),
            end_time: new Date(new Date(event.date).getTime() + 3 * 86400000).toISOString(),
            title: '',
            short_body: '',
            deep_link_target: '/readings/transits',
            delivered: false,
            is_read: false,
            status: 'pending',
            metadata: {
              dedupKey,
              eclipse_type: event.type,
              eclipse_sign: eclipseSign,
              natal_planet: np.name,
              natal_sign: np.sign,
              natal_house: house,
            },
          });
        }
      }
    }
  }

  // --- 4. SATURN RETURN DETECTION ---
  const natalSaturn = natalPlanets.find((p: any) => p.name === 'Saturn');
  if (natalSaturn?.longitude !== undefined) {
    const transitSaturnNow = transitLongitude('Saturn', now);
    const diff = Math.abs(((transitSaturnNow - natalSaturn.longitude) % 360 + 360) % 360);
    const normalDiff = diff > 180 ? 360 - diff : diff;

    if (normalDiff < 5) {
      alerts.push({
        id: `saturn_return_${now.toISOString().split('T')[0]}`,
        user_id: userId,
        event_type: normalDiff < 1.5 ? 'saturn_return_peak' : 'saturn_return_approaching',
        category: 'identity',
        importance_score: 10,
        start_time: new Date(now.getTime() - 30 * 86400000).toISOString(),
        peak_time: now.toISOString(),
        end_time: new Date(now.getTime() + 30 * 86400000).toISOString(),
        title: '',
        short_body: '',
        deep_link_target: '/readings/transits',
        delivered: false,
        is_read: false,
        status: 'active',
        metadata: {
          dedupKey: 'saturn_return',
          orb: normalDiff,
          natal_saturn_sign: natalSaturn.sign,
          natal_saturn_degree: Math.round(natalSaturn.degree || 0),
          transit_saturn_sign: getLongitudeSign(transitSaturnNow),
        },
      });
    }
  }

  // --- 5. MERCURY RETROGRADE IN USER'S HOUSES ---
  const activeRetros = getActiveRetrogrades();
  for (const retro of activeRetros) {
    if (retro.planet === 'Mercury') {
      const retroSign = retro.startSign;
      // Find which house this falls in for the user
      const signIndex = SIGN_NAMES.indexOf(retroSign);
      if (signIndex >= 0) {
        const lon = signIndex * 30 + 15; // mid-sign
        const house = getHouseForLongitude(lon, ascLon);

        const retroStart = new Date(retro.startDate);
        const retroEnd = new Date(retro.endDate);
        const isStarting = Math.abs(now.getTime() - retroStart.getTime()) < 2 * 86400000;
        const isEnding = Math.abs(now.getTime() - retroEnd.getTime()) < 2 * 86400000;

        if (isStarting) {
          const dedupKey = `merc_rx_start_${retro.startDate}`;
          if (!alerts.some(a => a.metadata?.dedupKey === dedupKey)) {
            alerts.push({
              id: dedupKey,
              user_id: userId,
              event_type: 'mercury_retrograde_start',
              category: 'communication',
              importance_score: 7,
              start_time: retroStart.toISOString(),
              peak_time: retroStart.toISOString(),
              end_time: retroEnd.toISOString(),
              title: '',
              short_body: '',
              deep_link_target: '/readings/transits',
              delivered: false,
              is_read: false,
              status: 'active',
              metadata: {
                dedupKey,
                retrograde_sign: retroSign,
                house,
                end_date: retro.endDate,
              },
            });
          }
        }

        if (isEnding) {
          const dedupKey = `merc_rx_end_${retro.endDate}`;
          if (!alerts.some(a => a.metadata?.dedupKey === dedupKey)) {
            alerts.push({
              id: dedupKey,
              user_id: userId,
              event_type: 'mercury_retrograde_end',
              category: 'communication',
              importance_score: 6,
              start_time: new Date(retroEnd.getTime() - 86400000).toISOString(),
              peak_time: retroEnd.toISOString(),
              end_time: new Date(retroEnd.getTime() + 86400000).toISOString(),
              title: '',
              short_body: '',
              deep_link_target: '/readings/transits',
              delivered: false,
              is_read: false,
              status: 'active',
              metadata: { dedupKey, retrograde_sign: retroSign, house },
            });
          }
        }
      }
    }
  }

  // Sort by importance (highest first), then by peak_time (soonest first)
  alerts.sort((a, b) => {
    if (b.importance_score !== a.importance_score) return b.importance_score - a.importance_score;
    return new Date(a.peak_time).getTime() - new Date(b.peak_time).getTime();
  });

  return alerts;
}

// ═══════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════

function getTransitEventType(
  transitPlanet: string,
  natalPoint: string,
  aspectType: string,
  score: number,
): CosmicAlertType {
  // Saturn return
  if (transitPlanet === 'Saturn' && natalPoint === 'Saturn' && aspectType === 'conjunction') {
    return score >= 9 ? 'saturn_return_peak' : 'saturn_return_approaching';
  }

  // Jupiter opportunity
  if (transitPlanet === 'Jupiter' && ['conjunction', 'trine', 'sextile'].includes(aspectType)) {
    return 'jupiter_opportunity';
  }

  // Venus love window
  if (transitPlanet === 'Venus' && ['conjunction', 'trine', 'sextile'].includes(aspectType) &&
      ['Venus', 'Mars', 'Moon', 'Sun', 'Ascendant'].includes(natalPoint)) {
    return 'venus_love_window';
  }

  // Mars caution
  if (transitPlanet === 'Mars' && ['conjunction', 'square', 'opposition'].includes(aspectType)) {
    return 'mars_caution_window';
  }

  // Generic transit types
  switch (aspectType) {
    case 'conjunction': return 'transit_conjunction_natal';
    case 'opposition': return 'transit_opposition_natal';
    case 'square': return 'transit_square_natal';
    case 'trine': return 'transit_trine_natal';
    default: return 'exact_major_transit';
  }
}
