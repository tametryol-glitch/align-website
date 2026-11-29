// SERVER COPY of align-app/src/services/ephemeris.ts. Keep in step.
/**
 * Keplerian ephemeris for geocentric planetary longitudes.
 *
 * Replaces the mean-longitude + sinusoidal-wobble approximation previously
 * used for transit display. The old approach was catastrophically wrong for
 * eccentric orbits (Pluto off by ~13°, misclassified sign) and faked
 * retrograde motion with a fixed-period sine wave that didn't line up with
 * real Earth-planet geometry (Saturn marked retrograde when it was direct).
 *
 * This module computes positions the correct way:
 *
 *   1) Evaluate the planet's time-varying Keplerian elements at the target
 *      date (JPL "Keplerian Elements for Approximate Positions 1800-2050 AD",
 *      Standish).
 *   2) Solve Kepler's equation (M = E − e sin E) for the eccentric anomaly.
 *   3) Convert to heliocentric ecliptic rectangular coordinates.
 *   4) Subtract Earth's heliocentric vector to get GEOCENTRIC coordinates.
 *   5) Project to the ecliptic as a longitude 0..360°.
 *
 * Accuracy: within ~0.5° for Pluto, well under 0.1° for the inner planets,
 * for the stated epoch range. More than sufficient for sign-level astrology.
 *
 * Retrograde motion falls out for free — when Earth overtakes an outer
 * planet, the geocentric longitude rate flips sign. No synthetic wobble.
 *
 * Pure function. No I/O. Cheap: each call does one Kepler solve per planet
 * plus one for Earth.
 */

// ── J2000 epoch ───────────────────────────────────────────────────────────

/** Julian date of J2000: 2000-01-01 12:00 TT. Off from UTC by ~69 sec in 2026 — astrologically negligible. */
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/** Julian centuries (36525 days) from J2000 for a given Date. */
function centuriesSinceJ2000(date: Date): number {
  const days = (date.getTime() - J2000_MS) / 86400_000;
  return days / 36525;
}

// ── Orbital elements ──────────────────────────────────────────────────────

interface Elements {
  /** Semi-major axis (AU). */
  a: number;
  /** Eccentricity. */
  e: number;
  /** Inclination (deg). */
  I: number;
  /** Mean longitude (deg). */
  L: number;
  /** Longitude of perihelion (deg). */
  w_bar: number;
  /** Longitude of ascending node (deg). */
  Omega: number;
  // Linear rates per Julian century, applied to each element.
  da: number; de: number; dI: number; dL: number; dw_bar: number; dOmega: number;
}

/**
 * Standish JPL mean elements (valid 1800 AD - 2050 AD). Widely published;
 * see https://ssd.jpl.nasa.gov/planets/approx_pos.html
 * Earth row represents the Earth-Moon barycenter; we treat it as Earth for
 * geocentric math (sub-degree accuracy loss).
 */
const ELEMENTS: Record<string, Elements> = {
  Mercury: {
    a: 0.38709927, e: 0.20563593, I: 7.00497902,
    L: 252.25032350, w_bar: 77.45779628, Omega: 48.33076593,
    da: 0.00000037, de: 0.00001906, dI: -0.00594749,
    dL: 149472.67411175, dw_bar: 0.16047689, dOmega: -0.12534081,
  },
  Venus: {
    a: 0.72333566, e: 0.00677672, I: 3.39467605,
    L: 181.97909950, w_bar: 131.60246718, Omega: 76.67984255,
    da: 0.00000390, de: -0.00004107, dI: -0.00078890,
    dL: 58517.81538729, dw_bar: 0.00268329, dOmega: -0.27769418,
  },
  Earth: {
    a: 1.00000261, e: 0.01671123, I: -0.00001531,
    L: 100.46457166, w_bar: 102.93768193, Omega: 0.0,
    da: 0.00000562, de: -0.00004392, dI: -0.01294668,
    dL: 35999.37244981, dw_bar: 0.32327364, dOmega: 0.0,
  },
  Mars: {
    a: 1.52371034, e: 0.09339410, I: 1.84969142,
    L: -4.55343205, w_bar: -23.94362959, Omega: 49.55953891,
    da: 0.00001847, de: 0.00007882, dI: -0.00813131,
    dL: 19140.30268499, dw_bar: 0.44441088, dOmega: -0.29257343,
  },
  Jupiter: {
    a: 5.20288700, e: 0.04838624, I: 1.30439695,
    L: 34.39644501, w_bar: 14.72847983, Omega: 100.47390909,
    da: -0.00011607, de: -0.00013253, dI: -0.00183714,
    dL: 3034.74612775, dw_bar: 0.21252668, dOmega: 0.20469106,
  },
  Saturn: {
    a: 9.53667594, e: 0.05386179, I: 2.48599187,
    L: 49.95424423, w_bar: 92.59887831, Omega: 113.66242448,
    da: -0.00125060, de: -0.00050991, dI: 0.00193609,
    dL: 1222.49362201, dw_bar: -0.41897216, dOmega: -0.28867794,
  },
  Uranus: {
    a: 19.18916464, e: 0.04725744, I: 0.77263783,
    L: 313.23810451, w_bar: 170.95427630, Omega: 74.01692503,
    da: -0.00196176, de: -0.00004397, dI: -0.00242939,
    dL: 428.48202785, dw_bar: 0.40805281, dOmega: 0.04240589,
  },
  Neptune: {
    a: 30.06992276, e: 0.00859048, I: 1.77004347,
    L: -55.12002969, w_bar: 44.96476227, Omega: 131.78422574,
    da: 0.00026291, de: 0.00005105, dI: 0.00035372,
    dL: 218.45945325, dw_bar: -0.32241464, dOmega: -0.00508664,
  },
  // Pluto was dropped from JPL's "approximate elements" table post-2006; these
  // are Standish's pre-2006 values, still widely republished and good to ~0.5°.
  Pluto: {
    a: 39.48211675, e: 0.24882730, I: 17.14001206,
    L: 238.92903833, w_bar: 224.06891629, Omega: 110.30393684,
    da: -0.00031596, de: 0.00005170, dI: 0.00004818,
    dL: 145.20780515, dw_bar: -0.04062942, dOmega: -0.01183482,
  },
};

// ── Math helpers ──────────────────────────────────────────────────────────

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

function norm360(x: number): number {
  return ((x % 360) + 360) % 360;
}

/** Solve Kepler's equation M = E − e sin E for E (radians). Newton-Raphson. */
function solveKepler(Mrad: number, e: number): number {
  // Bring M into (−π, π] so Newton converges cleanly near a root.
  let M = Mrad % (2 * Math.PI);
  if (M > Math.PI) M -= 2 * Math.PI;
  if (M <= -Math.PI) M += 2 * Math.PI;

  // Good initial guess per Danby.
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 10; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const dE = f / fp;
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}

/**
 * Heliocentric ecliptic rectangular position of a planet, in AU,
 * referred to the J2000 ecliptic and equinox.
 */
function heliocentricVec(
  planet: string,
  date: Date,
): [number, number, number] | null {
  const el = ELEMENTS[planet];
  if (!el) return null;

  const T = centuriesSinceJ2000(date);
  const a = el.a + el.da * T;
  const e = el.e + el.de * T;
  const I = (el.I + el.dI * T) * DEG;
  const L = (el.L + el.dL * T) * DEG;
  const w_bar = (el.w_bar + el.dw_bar * T) * DEG;
  const Omega = (el.Omega + el.dOmega * T) * DEG;
  const w = w_bar - Omega;              // argument of perihelion
  const M = L - w_bar;                  // mean anomaly

  const E = solveKepler(M, e);

  // Position in the orbital plane (perifocal frame).
  const xPrime = a * (Math.cos(E) - e);
  const yPrime = a * Math.sqrt(1 - e * e) * Math.sin(E);

  // Rotate to the ecliptic:
  //   R_z(Omega) · R_x(I) · R_z(w) · [xPrime, yPrime, 0]^T
  const cw = Math.cos(w), sw = Math.sin(w);
  const cI = Math.cos(I), sI = Math.sin(I);
  const cO = Math.cos(Omega), sO = Math.sin(Omega);

  const x = (cw * cO - sw * sO * cI) * xPrime + (-sw * cO - cw * sO * cI) * yPrime;
  const y = (cw * sO + sw * cO * cI) * xPrime + (-sw * sO + cw * cO * cI) * yPrime;
  const z = (sw * sI) * xPrime + (cw * sI) * yPrime;

  return [x, y, z];
}

// ── Public API ────────────────────────────────────────────────────────────

/**
 * Geocentric ecliptic longitude (0..360°) of a planet on the given date.
 *
 * Supports Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto, and
 * Sun (computed as anti-position of Earth). Returns `null` for names the
 * table doesn't recognize — callers (e.g. transitCalc) should fall back to
 * their existing logic for Moon / North Node / South Node.
 */
export function geocentricLongitude(planet: string, date: Date): number | null {
  if (planet === 'Sun') {
    // Geocentric Sun = opposite of Earth's heliocentric position.
    const earth = heliocentricVec('Earth', date);
    if (!earth) return null;
    const lon = Math.atan2(-earth[1], -earth[0]) * RAD;
    return norm360(lon);
  }

  if (!ELEMENTS[planet]) return null;

  const p = heliocentricVec(planet, date);
  const e = heliocentricVec('Earth', date);
  if (!p || !e) return null;

  const xg = p[0] - e[0];
  const yg = p[1] - e[1];
  // zg would be used if we needed ecliptic LATITUDE; for longitude it cancels.
  const lon = Math.atan2(yg, xg) * RAD;
  return norm360(lon);
}

/**
 * Is the planet apparently retrograde on `date`? Computed by sampling the
 * longitude one day later and checking the shortest-path direction of motion.
 * Returns `null` for names the ephemeris doesn't handle (Moon, Nodes).
 */
export function isRetrograde(planet: string, date: Date): boolean | null {
  const now = geocentricLongitude(planet, date);
  if (now === null) return null;
  const tomorrow = geocentricLongitude(planet, new Date(date.getTime() + 86400_000));
  if (tomorrow === null) return null;
  let diff = tomorrow - now;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff < 0;
}

/** The set of planet names this ephemeris supports. Useful for routing fallbacks. */
export const KEPLERIAN_PLANETS: readonly string[] = [
  'Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto',
];

// Exposed for tests / debugging — do not import from UI code.
export const __internals = {
  solveKepler,
  heliocentricVec,
  centuriesSinceJ2000,
  norm360,
  ELEMENTS,
};
