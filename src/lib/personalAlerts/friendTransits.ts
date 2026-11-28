// SERVER COPY of the detection in align-app/src/services/friendTransitService.ts.
// Uses only the friend's publicly shared sun sign.

const SIGNS = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
];

const MAJOR_ASPECTS = [
  { name: 'conjunction', angle: 0, orb: 8, desc: 'is conjunct' },
  { name: 'opposition', angle: 180, orb: 8, desc: 'opposes' },
  { name: 'square', angle: 90, orb: 7, desc: 'squares' },
  { name: 'trine', angle: 120, orb: 7, desc: 'trines' },
];

// Mean orbital periods in days and J2000 starting longitudes
const BODIES = [
  { name: 'Jupiter', period: 4332.59, lon0: 34.4 },
  { name: 'Saturn', period: 10759.22, lon0: 49.94 },
  { name: 'Uranus', period: 30688.5, lon0: 313.23 },
  { name: 'Neptune', period: 60182.0, lon0: 304.88 },
  { name: 'Pluto', period: 90560.0, lon0: 238.93 },
];

export interface Friend { id: string; name: string; sunSign: string | null }

export interface FriendTransit {
  key: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

export function findFriendTransits(friends: Friend[], now: Date): FriendTransit[] {
  const days = (now.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const planets = BODIES.map((b) => ({ name: b.name, lon: (((b.lon0 + (360 * days) / b.period) % 360) + 360) % 360 }));
  const found: FriendTransit[] = [];

  for (const friend of friends) {
    const index = SIGNS.indexOf(friend.sunSign || '');
    if (index < 0) continue;
    const friendLon = index * 30 + 15;
    for (const planet of planets) {
      let diff = Math.abs(planet.lon - friendLon) % 360;
      if (diff > 180) diff = 360 - diff;
      for (const aspect of MAJOR_ASPECTS) {
        if (Math.abs(diff - aspect.angle) > aspect.orb) continue;
        const important = aspect.name === 'conjunction' || aspect.name === 'opposition'
          || planet.name === 'Saturn' || planet.name === 'Pluto';
        if (!important) continue;
        found.push({
          key: `${friend.id}:${planet.name}:${aspect.name}`,
          title: `${planet.name} Transit for ${friend.name}`,
          body: `${planet.name} ${aspect.desc} ${friend.name}'s Sun in ${friend.sunSign}`,
          data: {
            friend_id: friend.id,
            friend_name: friend.name,
            planet: planet.name,
            aspect: aspect.name,
            friend_sign: friend.sunSign as string,
          },
        });
      }
    }
  }
  return found;
}
