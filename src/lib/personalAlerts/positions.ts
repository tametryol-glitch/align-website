// Real geocentric ecliptic longitudes for alert calculations.
//
// Planets come from the Keplerian orbit solver in ephemeris.ts. The Moon uses
// its mean longitude plus the largest periodic terms. Do not replace either with
// "epoch + daily motion": that put Mars more than 100 degrees from where it was.
//
// SERVER COPY of align-app/src/services/transitPositions.ts. Keep in step.

import { geocentricLongitude } from './ephemeris';

const RAD = Math.PI / 180;

function moonLongitude(date: Date): number {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525.0;
  const L = 218.3165 + 481267.8813 * T;
  const M = (134.9634 + 477198.8676 * T) * RAD;   // Moon's mean anomaly
  const F = (93.2721 + 483202.0175 * T) * RAD;    // argument of latitude
  const D = (297.8502 + 445267.1115 * T) * RAD;   // elongation from the Sun
  const Ms = (357.5291 + 35999.0503 * T) * RAD;   // Sun's mean anomaly
  const lon = L
    + 6.289 * Math.sin(M)
    + 1.274 * Math.sin(2 * D - M)
    + 0.658 * Math.sin(2 * D)
    + 0.214 * Math.sin(2 * M)
    - 0.186 * Math.sin(Ms)
    - 0.114 * Math.sin(2 * F);
  return ((lon % 360) + 360) % 360;
}

/** Longitude 0..360 of the Sun, Moon or Mercury..Pluto. Throws for other names. */
export function transitLongitude(planet: string, date: Date): number {
  if (planet === 'Moon') return moonLongitude(date);
  const lon = geocentricLongitude(planet, date);
  if (lon === null) throw new Error(`No ephemeris for ${planet}`);
  // The orbit elements are measured from the year 2000 equinox; astrology uses
  // the equinox of date, which precesses about 1.397 degrees per century.
  const centuries = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / (86400000 * 36525);
  return (lon + 1.39697 * centuries + 360) % 360;
}
