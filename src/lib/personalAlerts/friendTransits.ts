// Moved here from the app's old friendTransitService. Uses only the friend's publicly shared sun sign.

import { transitLongitude } from './positions';

const BODIES = ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];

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

export interface Friend { id: string; name: string; sunSign: string | null }

export interface FriendTransit {
  key: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

export function findFriendTransits(friends: Friend[], now: Date): FriendTransit[] {
  const planets = BODIES.map((name) => ({ name, lon: transitLongitude(name, now) }));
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
