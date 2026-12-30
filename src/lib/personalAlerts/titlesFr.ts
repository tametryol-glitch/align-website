/**
 * French alert titles. Only the title is translated here; bodies stay as the
 * English generators write them. Members are addressed as "vous", like the app.
 */

import type { CosmicAlert } from './generator';
import type { CosmicEvent } from '@/lib/cosmicEvents';

/** True for 'fr', 'fr-CA' and the like. */
export const isFrench = (language: string | null | undefined): boolean =>
  /^fr\b/i.test(language ?? '');

const PLANETS: Record<string, string> = {
  Sun: 'le Soleil', Moon: 'la Lune', Mercury: 'Mercure', Venus: 'Vénus', Mars: 'Mars',
  Jupiter: 'Jupiter', Saturn: 'Saturne', Uranus: 'Uranus', Neptune: 'Neptune', Pluto: 'Pluton',
  Chiron: 'Chiron', 'North Node': 'le Nœud Nord', 'South Node': 'le Nœud Sud',
  Ascendant: 'l’Ascendant', MC: 'le Milieu du Ciel',
};

// "votre" takes no gender, so these slot into any sentence.
const YOUR: Record<string, string> = {
  Sun: 'votre Soleil', Moon: 'votre Lune', Mercury: 'votre Mercure', Venus: 'votre Vénus',
  Mars: 'votre Mars', Jupiter: 'votre Jupiter', Saturn: 'votre Saturne', Uranus: 'votre Uranus',
  Neptune: 'votre Neptune', Pluto: 'votre Pluton', Chiron: 'votre Chiron',
  'North Node': 'votre Nœud Nord', 'South Node': 'votre Nœud Sud',
  Ascendant: 'votre Ascendant', MC: 'votre Milieu du Ciel',
};

const SIGNS: Record<string, string> = {
  Aries: 'Bélier', Taurus: 'Taureau', Gemini: 'Gémeaux', Cancer: 'Cancer', Leo: 'Lion',
  Virgo: 'Vierge', Libra: 'Balance', Scorpio: 'Scorpion', Sagittarius: 'Sagittaire',
  Capricorn: 'Capricorne', Aquarius: 'Verseau', Pisces: 'Poissons',
};

const HOUSE_AREAS: Record<number, string> = {
  1: 'identité et image de soi', 2: 'argent et valeurs', 3: 'communication et apprentissage',
  4: 'foyer et famille', 5: 'amour et créativité', 6: 'santé et travail quotidien',
  7: 'relations et partenariats', 8: 'transformation et ressources partagées',
  9: 'savoir et voyages', 10: 'carrière et image publique',
  11: 'amis et projets d’avenir', 12: 'spiritualité et inconscient',
};

const planet = (name: unknown): string => PLANETS[String(name)] ?? String(name ?? 'une planète');
const yours = (name: unknown): string => YOUR[String(name)] ?? 'votre thème';
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const area = (house: unknown): string => HOUSE_AREAS[Number(house)] ?? 'votre thème';

/** Same alert, same wording; different alerts get different wording. */
function choose(seed: string, options: string[]): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return options[hash % options.length];
}

export function frenchAlertTitle(alert: CosmicAlert): string {
  const m = (alert.metadata || {}) as Record<string, any>;
  const pick = (options: string[]) => choose(alert.id, options);
  const tp = capital(planet(m.transit_planet));
  const np = yours(m.natal_point);

  switch (alert.event_type) {
    case 'saturn_return_peak':
      return pick([
        'Votre retour de Saturne culmine aujourd’hui',
        'Saturne revient exactement à sa place de naissance',
        'Le cycle de 29 ans se referme aujourd’hui',
      ]);
    case 'saturn_return_approaching':
      return pick([
        'Votre retour de Saturne approche',
        'Saturne se rapproche : le bilan commence',
        'Le cap des 29 ans est proche',
      ]);
    case 'full_moon_house': {
      const zone = area(m.moon_house || m.house);
      return pick([
        `Pleine Lune : ${zone}`,
        `La Pleine Lune éclaire votre zone ${zone}`,
        `Ce soir, la Pleine Lune met en lumière : ${zone}`,
      ]);
    }
    case 'new_moon_house': {
      const zone = area(m.moon_house || m.house);
      return pick([
        `Nouvelle Lune : ${zone}`,
        `Un nouveau départ s’ouvre : ${zone}`,
        `La Nouvelle Lune tourne une page : ${zone}`,
      ]);
    }
    case 'mercury_retrograde_start':
      return pick([
        'Mercure rétrograde commence : l’heure de relire',
        `Mercure devient rétrograde : ${area(m.house)}`,
      ]);
    case 'mercury_retrograde_end':
      return pick([
        'Mercure redevient direct : la clarté revient',
        `Mercure avance à nouveau : ${area(m.house)}`,
      ]);
    case 'eclipse_hit': {
      const eclipse = m.eclipse_type === 'solar_eclipse' ? 'Éclipse solaire' : 'Éclipse lunaire';
      const point = yours(m.natal_planet);
      return pick([`${eclipse} sur ${point}`, `${eclipse} : ${point} est touché`]);
    }
    case 'jupiter_opportunity': {
      const zone = area(m.natal_house);
      return pick([
        `Jupiter vous ouvre une porte : ${zone}`,
        `La chance circule : ${zone}`,
      ]);
    }
    case 'venus_love_window':
      return pick([
        'Vénus vous ouvre une fenêtre amoureuse',
        'Votre charme est au sommet aujourd’hui',
        'Vénus augmente votre magnétisme',
        'Ce soir favorise l’amour, l’argent et la beauté',
      ]);
    case 'mars_caution_window':
      return pick([
        'L’énergie de Mars monte : canalisez-la',
        'Mars est actif : bougez avant de répondre',
        'Mars chauffe votre thème aujourd’hui',
      ]);
    case 'transit_conjunction_natal':
      return pick([`${tp} rejoint ${np} : un cycle commence`, `${tp} conjoint à ${np}`]);
    case 'transit_opposition_natal':
      return pick([`${tp} s’oppose à ${np}`, `Effet miroir : ${planet(m.transit_planet)} face à ${np}`]);
    case 'transit_square_natal':
      return pick([`${tp} au carré de ${np} : friction utile`, `La pression monte : ${planet(m.transit_planet)} défie ${np}`]);
    case 'transit_trine_natal':
      return pick([`${tp} en trigone à ${np} : tout circule`, `${tp} et ${np} avancent ensemble`]);
    case 'retrograde_station':
      return pick([
        `${tp} devient rétrograde : on revoit`,
        `${tp} fait demi-tour : ralentissez`,
      ]);
    default:
      return pick([
        'Le ciel active votre thème',
        'Quelque chose bouge dans votre thème aujourd’hui',
        'Un point de votre thème s’allume',
      ]);
  }
}

const PHASES: Partial<Record<CosmicEvent['type'], string>> = {
  new_moon: 'Nouvelle Lune', full_moon: 'Pleine Lune',
  first_quarter: 'Premier quartier', last_quarter: 'Dernier quartier',
  solar_eclipse: 'Éclipse solaire', lunar_eclipse: 'Éclipse lunaire',
};

/** Title for the daily sky event. Anything unrecognised keeps its English title. */
export function frenchEventTitle(event: CosmicEvent): string {
  // The English title leads with its emoji; carry it over.
  const emoji = event.title.split(' ')[0];
  const sign = SIGNS[event.sign ?? ''];
  const body = event.planet ? capital(planet(event.planet)) : '';
  const phase = PHASES[event.type];

  if (phase && sign) return `${emoji} ${phase} en ${sign}`;
  if (event.type === 'retrograde_start' && body) return `${emoji} ${body} devient rétrograde`;
  if (event.type === 'retrograde_end' && body) return `${emoji} ${body} redevient direct`;
  if (event.type === 'ingress' && body && sign) return `${emoji} ${body} entre en ${sign}`;
  return event.title;
}

export const frenchEventCountTitle = (count: number): string =>
  `${count} nouveaux événements cosmiques aujourd’hui`;

export function frenchFriendTitle(planetName: unknown, friendName: unknown): string {
  const friend = friendName === 'Your friend' ? 'votre ami' : String(friendName ?? 'votre ami');
  return `${capital(planet(planetName))} : un transit pour ${friend}`;
}
