/**
 * Cosmic Alert Copy Service — Premium Notification Content Generator
 *
 * Generates emotionally intelligent, astrologically accurate notification
 * copy that reads like a message from a trusted astrologer friend —
 * personal, honest, and impossible to ignore.
 *
 * Every notification follows this structure:
 *   1. Astrological event (what)
 *   2. Life area affected (where)
 *   3. Emotional meaning (why it matters to YOU)
 *   4. Practical cue (what to do about it)
 *
 * Text is randomized so no two notifications ever feel templated.
 */

import type { CosmicAlert, AlertTone, CosmicAlertType, AlertCategory } from './generator';
import { pickFresh } from './randomizer';

// ═══════════════════════════════════════════════════════════════════
// Randomizer — no two notifications feel the same
// ═══════════════════════════════════════════════════════════════════

// Derive a stable pool key from the array's content so pickFresh can track
// recency per pool without requiring every callsite to pass a key explicitly.
// Every pool in this file leads with a unique string, so first-item + length
// produces distinct keys across our ~50+ pools.
function poolKey(arr: readonly string[]): string {
  return `cosmicAlert:${arr.length}:${arr[0]?.slice(0, 60) ?? ''}`;
}

const pick = <T,>(arr: T[]): T => {
  if (arr.length > 1 && typeof arr[0] === 'string') {
    const strs = arr as unknown as string[];
    return pickFresh(poolKey(strs), strs) as unknown as T;
  }
  return arr[Math.floor(Math.random() * arr.length)];
};

// ═══════════════════════════════════════════════════════════════════
// House Themes — deeply personal, not textbook
// ═══════════════════════════════════════════════════════════════════

const HOUSE_THEMES: Record<number, { area: string; keywords: string; personal: string }> = {
  1:  { area: 'identity & self-image', keywords: 'how you present yourself, personal reinvention', personal: 'who you are becoming' },
  2:  { area: 'money & values', keywords: 'income, self-worth, material security', personal: 'what you own and what owns you' },
  3:  { area: 'communication & learning', keywords: 'conversations, siblings, short trips, ideas', personal: 'how you think and what you say' },
  4:  { area: 'home & family', keywords: 'roots, emotional foundation, living situation', personal: 'where you come from and where you feel safe' },
  5:  { area: 'love & creativity', keywords: 'romance, children, self-expression, joy', personal: 'what makes you come alive' },
  6:  { area: 'health & daily work', keywords: 'routines, wellness, service, coworkers', personal: 'how you take care of yourself' },
  7:  { area: 'relationships & partnerships', keywords: 'marriage, business partners, one-on-one bonds', personal: 'the people you choose and the people who choose you' },
  8:  { area: 'transformation & shared resources', keywords: 'intimacy, debt, inheritance, rebirth', personal: 'what you hide and what transforms you' },
  9:  { area: 'higher learning & travel', keywords: 'philosophy, foreign lands, truth-seeking', personal: 'what you believe in and where you are going' },
  10: { area: 'career & public image', keywords: 'reputation, ambition, authority, legacy', personal: 'what you are building in the world' },
  11: { area: 'community & future vision', keywords: 'friends, networks, hopes, social impact', personal: 'your people and your vision for the future' },
  12: { area: 'spirituality & the unconscious', keywords: 'dreams, solitude, healing, surrender', personal: 'what lives beneath the surface' },
};

// ═══════════════════════════════════════════════════════════════════
// Planet Personalities — for natural, conversational copy
// ═══════════════════════════════════════════════════════════════════

const PLANET_VOICE: Record<string, { gentle: string; direct: string; intense: string }> = {
  Sun:     { gentle: 'your core self',           direct: 'your identity',           intense: 'everything you are' },
  Moon:    { gentle: 'your inner world',         direct: 'your emotional core',     intense: 'the part of you nobody sees' },
  Mercury: { gentle: 'how you communicate',      direct: 'your mind',               intense: 'the way you think and process reality' },
  Venus:   { gentle: 'your heart',               direct: 'love and attraction',     intense: 'what you desire most' },
  Mars:    { gentle: 'your drive',               direct: 'your ambition and anger', intense: 'the fire inside you' },
  Jupiter: { gentle: 'your growth',              direct: 'expansion and luck',      intense: 'where more is on offer if you ask for it' },
  Saturn:  { gentle: 'your discipline',          direct: 'your responsibility',     intense: 'the part of your life being tested' },
  Uranus:  { gentle: 'your need for change',     direct: 'sudden shifts',           intense: 'the lightning bolt heading for your life' },
  Neptune: { gentle: 'your dreams',              direct: 'intuition and illusion',  intense: 'the boundary between what is real and what you wish were real' },
  Pluto:   { gentle: 'deep transformation',      direct: 'power and rebirth',       intense: 'the part of you that must die so something new can live' },
};

// ═══════════════════════════════════════════════════════════════════
// Title Generators — short, punchy, scroll-stopping
// ═══════════════════════════════════════════════════════════════════

function generateTitle(alert: CosmicAlert, tone: AlertTone): string {
  const m = alert.metadata || {};

  switch (alert.event_type) {
    case 'saturn_return_peak':
      return pick([
        'Your Saturn Return peaks today',
        'Saturn is exact on its birthplace: the reckoning is here',
        'Saturn Return climax: what was built gets weighed',
        'The 29-year circle closes today',
        'Peak Saturn Return. The verdict lands.',
        'Saturn crosses the line it drew at your birth',
        'Your Saturn Return hits exact: everything real stays',
        'Saturn meets itself in your chart: this is the day',
      ]);

    case 'saturn_return_approaching':
      return pick([
        'Saturn Return approaching: a defining chapter begins',
        'Saturn is closing in. The audit is starting.',
        'A few degrees from your Saturn Return: the pressure builds',
        'Your Saturn Return is on the horizon',
        'Saturn is circling back to where it sat at your birth',
        'The 29-year mark is close. Things are about to get real.',
        'Saturn approaches: what can\'t hold weight starts to creak',
      ]);

    case 'full_moon_house': {
      const house = m.moon_house || m.house || 0;
      const ht = HOUSE_THEMES[house];
      return pick([
        `Full Moon illuminating ${ht?.personal || `your ${ordinal(house)} house`}`,
        `Full Moon tonight: truth surfaces around ${ht?.area || 'your chart'}`,
        `The Full Moon is lighting up ${ht?.personal || `house ${house}`}`,
        `Full Moon in your zone of ${ht?.area || 'the chart'}`,
        `Climax night. Full Moon on ${ht?.personal || `house ${house}`}`,
        `Tonight's Full Moon falls on ${ht?.area || 'a tender spot'}`,
        `Full Moon pulls ${ht?.personal || 'this area'} into the spotlight`,
      ]);
    }

    case 'new_moon_house': {
      const house = m.moon_house || m.house || 0;
      const ht = HOUSE_THEMES[house];
      return pick([
        `New Moon reset in ${ht?.personal || `your ${ordinal(house)} house`}`,
        `Fresh start energy around ${ht?.area || 'your chart'}`,
        `New Moon: a page turns in ${ht?.area || 'your life'}`,
        `Seed-planting night for ${ht?.personal || 'the new chapter'}`,
        `Quiet beginning under tonight's New Moon`,
        `New Moon over ${ht?.personal || 'a fresh frontier'}`,
        `A blank page opens in your ${ht?.area || 'chart'}`,
      ]);
    }

    case 'mercury_retrograde_start': {
      const house = m.house || 0;
      const ht = HOUSE_THEMES[house];
      return pick([
        `Mercury retrograde begins: ${ht?.personal || 'slow down'}`,
        `Mercury stations retrograde in your ${ordinal(house)} house`,
        `Mercury is going backwards through ${ht?.area || 'your chart'}`,
        `Mercury turns retrograde: review season opens`,
        `Mercury reverses course in ${ht?.personal || 'this area'}`,
        `Mercury retrograde begins. Watch what resurfaces.`,
        `The backward-step starts today. Mercury retro in ${ht?.area || 'your chart'}`,
      ]);
    }

    case 'mercury_retrograde_end': {
      const house = m.house || 0;
      const ht = HOUSE_THEMES[house];
      return pick([
        `Mercury retrograde ends: clarity returns`,
        `The fog lifts in your ${ordinal(house)} house`,
        `Mercury goes direct: move forward now`,
        `Mercury stations direct in ${ht?.area || 'your chart'}`,
        `Review season closes. Mercury forward again.`,
        `Mercury finishes its retrograde through ${ht?.personal || 'this area'}`,
        `Green light. Mercury resumes direct motion`,
      ]);
    }

    case 'eclipse_hit': {
      const eclType = m.eclipse_type === 'solar_eclipse' ? 'Solar eclipse' : 'Lunar eclipse';
      const point = m.natal_planet || 'chart';
      return pick([
        `${eclType} activating your natal ${point}`,
        `Eclipse hits your ${point}: a fated shift arrives`,
        `${eclType} on your ${point}. The weather turns.`,
        `Your natal ${point} catches today's ${eclType.toLowerCase()}`,
        `${eclType} lands on your ${point}: pay attention`,
        `Fate knocks: ${eclType.toLowerCase()} conjunct your ${point}`,
        `The ${eclType.toLowerCase()} sits directly on your ${point}`,
      ]);
    }

    case 'jupiter_opportunity': {
      const house = m.natal_house || 0;
      const ht = HOUSE_THEMES[house];
      return pick([
        `Jupiter opportunity: ${ht?.area || `house ${house}`}`,
        `Jupiter is opening a door in ${ht?.personal || 'your chart'}`,
        `Luck is flowing toward ${ht?.area || 'you'} right now`,
        `Jupiter widens the room for ${ht?.personal || 'this area'}`,
        `An opening appears in your ${ht?.area || 'chart'}. Jupiter's signature`,
        `Jupiter touches a soft spot in ${ht?.area || 'your chart'}`,
        `Tailwind from Jupiter through ${ht?.personal || 'this zone'}`,
      ]);
    }

    case 'venus_love_window':
      return pick([
        'Venus is opening a love window for you',
        'Your charm peaks today. Venus says yes',
        'A Venus window opens. Beauty and connection amplify.',
        'Venus is turning up the magnetism',
        'Tonight favors love, money, and anything beautiful',
        'Venus is warm in your direction today',
        'A gentle pull from Venus: the easy-yes kind',
      ]);

    case 'mars_caution_window': {
      const point = m.natal_point || '';
      return pick([
        `Mars energy rising: channel it, don't collide with it`,
        `High-voltage transit${point ? ` hitting your ${point}` : ''}`,
        `Mars is live. Move your body before it moves your mouth.`,
        `Heat moving through your chart today. Mars`,
        `Short-fuse weather${point ? ` on your ${point}` : ''}. Mars transit active`,
        `Mars is sharp in your chart. Use it on a problem, not a person.`,
        `Restless, combative current from Mars today`,
      ]);
    }

    case 'transit_conjunction_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return pick([
        `${tp} meets your natal ${np}: something begins`,
        `${tp} conjunct your ${np}`,
        `${tp} activates your ${np} today`,
        `${tp} lands on your ${np}`,
        `A cycle opens: ${tp} sits on your ${np}`,
        `${tp} merges with your ${np}: pay attention to what shows up`,
        `Seed day: ${tp} conjunct your natal ${np}`,
      ]);
    }

    case 'transit_opposition_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return pick([
        `${tp} opposing your ${np}: the mirror is up`,
        `${tp} faces off with your natal ${np}`,
        `A mirror appears: ${tp} opposite your ${np}`,
        `${tp} stands across from your ${np}`,
        `Tension across the chart: ${tp} opposes ${np}`,
        `${tp} pulls on your ${np} from the other side`,
        `Polarity day: ${tp} opposite your ${np}`,
      ]);
    }

    case 'transit_square_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return pick([
        `${tp} squaring your ${np}: productive friction`,
        `Pressure rising: ${tp} challenges your ${np}`,
        `${tp} pushes against your ${np}`,
        `${tp} square your ${np}: the stuck spot lights up`,
        `Ninety-degree tension: ${tp} on your ${np}`,
        `${tp} catches your ${np} at an awkward angle`,
        `${tp} grinds against your ${np} today`,
      ]);
    }

    case 'transit_trine_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return pick([
        `${tp} trines your ${np}: easy current flows`,
        `Flow state: ${tp} harmonizes with your ${np}`,
        `${tp} and your ${np} are running together`,
        `${tp} trine your ${np}: open lane`,
        `Favorable angle: ${tp} to your ${np}`,
        `${tp} slips into alignment with your ${np}`,
        `A tailwind between ${tp} and your ${np}`,
      ]);
    }

    case 'retrograde_station': {
      const planet = m.transit_planet || '?';
      return pick([
        `${planet} stations retrograde: review begins`,
        `${planet} turns backward. Slow down in this area.`,
        `${planet} retro: time to revisit before you revise`,
        `${planet} is about to reverse: hold on launches`,
        `${planet} stations. The forward motion pauses.`,
        `${planet} stops and turns around today`,
        `Retrograde station: ${planet} flips direction`,
      ]);
    }

    default:
      return pick([
        'A cosmic shift is activating your chart',
        'Something is moving in your chart today',
        'The sky is speaking to your chart right now',
        'An angle is sharpening in your chart',
        'A thread in your chart just lit up',
        'Weather change: the sky is touching a natal point',
      ]);
  }
}

// ═══════════════════════════════════════════════════════════════════
// Short Body — push notification text (2-3 sentences, deeply personal)
// ═══════════════════════════════════════════════════════════════════

function generateShortBody(alert: CosmicAlert, tone: AlertTone): string {
  const m = alert.metadata || {};
  const house = m.natal_house || m.moon_house || m.house;
  const ht = house ? HOUSE_THEMES[house] : null;

  switch (alert.event_type) {
    case 'saturn_return_peak':
      return pick([
        'Saturn sits exactly where it was the day you were born. Structures get weighed today: the career, the relationships, the identity. Weight-bearing beams stay. Decorative ones come down.',
        'Saturn reveals more than it punishes. Today you see clearly which parts of your life were built by you and which were inherited from someone else\'s plan. Build from the first set.',
        'Your Saturn Return is peaking. The version of you who started this cycle does not need to finish it. Let the reshaping happen: it has been coming for 29 years.',
        'The test that sounds dramatic in astrology blogs is usually the quiet kind: one honest conversation, one resignation letter, one boundary held for the first time. That\'s today.',
        'Saturn wraps its hand around a long arc of your life and tightens. What holds, holds. Everything else gets to be free to go.',
        'This is the day the bill arrives. Whatever you have been deferring (the conversation, the decision, the real work) gets settled now.',
        'The line you drew for yourself 29 years ago is being inspected. Redraw it if you need to. That\'s what this transit is for.',
      ]);

    case 'saturn_return_approaching':
      return pick([
        'The foundations are being examined early. Anything stacked on shaky ground starts to wobble weeks before Saturn arrives. Better you feel it now than later.',
        'Saturn is approaching its birthplace in your chart: once every 29 years. The question it brings: whose life are you actually living?',
        'Weeks of creak and strain are normal before a Saturn Return. The framework of your adult life is preparing to carry more weight.',
        'Saturn gives warning before it gives weight. The uneasy feeling is the warning. Use the lead time.',
        'You can feel the pressure change before the storm front arrives. This is that.',
        'A long arc of your life is reaching its evaluation period. Career, commitments, the promises you made to yourself at the start of your twenties, all on the table soon.',
      ]);

    case 'full_moon_house':
      if (house === 7) return pick([
        'Something in your closest relationship is reaching a tipping point. The Full Moon is revealing what was already there, not manufacturing it. Let the truth show itself without forcing a resolution.',
        'The people closest to you are mirroring something back tonight. What annoys you in them is information about yourself: read it honestly.',
        'Partnership dynamics peak under tonight\'s sky. Who is doing the asking. Who is doing the giving. Whether the numbers are even.',
        'The other side of the table comes into focus. Your one-on-one relationships are under a bright light: the kind that makes makeup choices look obvious.',
        'A quiet imbalance in a close bond gets loud tonight. That\'s the gift of a seventh-house Full Moon: it stops letting you ignore the obvious.',
      ]);
      if (house === 10) return pick([
        'Your career and public reputation are under the Full Moon spotlight tonight. A milestone lands, or a truth about your ambitions surfaces. Either way, people are watching.',
        'The Full Moon is illuminating your career house. If the work is good, this is your visible moment. If something is off, you\'ll feel it by morning.',
        'What you have been building stops being private tonight. The shape of it shows in the light.',
        'A tenth-house Full Moon puts your public-facing life on a stage. Own what you see. Adjust what you don\'t.',
        'Recognition arrives, or a reckoning does. Both are possible under this sky.',
      ]);
      if (house === 4) return pick([
        'Deep family patterns surface tonight. The Full Moon reaches into your roots: home, ancestors, the feelings you\'ve been carrying since childhood. Let them come up.',
        'The Full Moon hits your foundation tonight. Home, family, or a long-held emotion peaks. Tears tonight are old ones finally finding the door.',
        'What you built your emotional house on gets inspected under tonight\'s sky. Check the plumbing under the floorboards.',
        'A memory you haven\'t thought about in years arrives with a Full Moon delivery slip. Sit with it.',
        'Tonight\'s Full Moon falls where you store your inheritance: the emotional kind. Something from the line behind you asks to be seen.',
      ]);
      if (house === 1) return pick([
        'Tonight\'s Full Moon illuminates you: your body, your presence, the way people read you. Something about your identity sharpens. The six-month-ago version of you is no longer accurate.',
        'The Full Moon is lighting up your first house. The face you show and the self you are under it have to match tonight.',
        'A mirror moment. What you project and what you actually are get compared in real time.',
        'The light falls on the person doing the living. You\'re the subject of tonight\'s sky.',
        'First-house Full Moon: you become visible even to yourself.',
      ]);
      return ht
        ? pick([
          `The Full Moon is peaking in your zone of ${ht.personal}. Feelings around ${ht.area} reach a climax. Observe rather than solve: this sky is for noticing.`,
          `Something about ${ht.personal} is being revealed tonight. The Full Moon shows what was already there, waiting. Let it breathe.`,
          `Tonight\'s sky pulls ${ht.personal} into full illumination. What you\'ve been half-feeling becomes clearly felt.`,
          `A climax arrives in your ${ht.area} zone. Whatever was building here hits peak intensity.`,
          `Tonight, the territory of ${ht.personal} is floodlit. You see the whole map.`,
        ])
        : 'Emotional clarity arrives tonight. The Full Moon exposes what you have been avoiding. Whatever it shows, take it as information.';

    case 'new_moon_house':
      return ht
        ? pick([
          `A quiet reset is happening in your zone of ${ht.personal}. The New Moon hands you a blank page. Pick one intention and mean it.`,
          `New Moon energy is seeding something in your ${ht.area} zone. Results aren\'t immediate: that\'s how seeds work. Plant now.`,
          `The New Moon gives you the opening move in your ${ht.area}. Spend it on one real thing, not a wish list.`,
          `Dark sky tonight means fertile soil in your ${ht.area} house. What do you actually want here?`,
          `A seed-planting moon falls in your ${ht.area}. The smallest honest intention outperforms the biggest vague one.`,
          `Fresh start available in your ${ht.area} zone. Small move today becomes visible in six months.`,
        ])
        : 'Fresh energy arrives. The New Moon is the cosmic equivalent of a blank notebook. Write one line that matters.';

    case 'mercury_retrograde_start':
      return ht
        ? pick([
          `Mercury is slowing down through your ${ht.area} zone. Expect re-runs: conversations revisited, plans reconsidered, old contacts resurfacing. Read twice before you sign once.`,
          `Mercury retrograde in your ${ordinal(house!)} house puts ${ht.personal} on instant replay. Old texts, half-finished conversations, second thoughts, all available for review.`,
          `Backward motion begins in your ${ht.area} zone today. Anything you rushed through here is about to come back around for a closer look.`,
          `Your ${ordinal(house!)} house gets a review period. Back up your data, re-read important messages, and let old questions ask themselves again.`,
          `Mercury reverses through ${ht.personal} starting today. The slowdown is the point: small fixes now prevent big ones later.`,
        ])
        : 'Mercury is going backwards. Communication slows, tech acts up, and old threads resurface. Treat the next three weeks as a review period, not a dead zone.';

    case 'mercury_retrograde_end':
      return ht
        ? pick([
          `Clarity returns to your ${ht.area}. Conversations that were stuck can finally move. Decisions that felt foggy get their edges back. Go.`,
          `Mercury goes direct in your ${ordinal(house!)} house. The delays around ${ht.personal} lift. What you learned while waiting becomes useful now.`,
          `The pause ends in your ${ht.area} zone. What you re-examined during the retrograde is ready to be acted on.`,
          `Your ${ht.area} gets its forward gear back today. Send the thing you have been sitting on.`,
        ])
        : 'The fog lifts. Mercury goes direct and the delays, misfires, and second-guessing start to clear. What was stuck begins moving.';

    case 'eclipse_hit': {
      const point = m.natal_planet || 'chart';
      return pick([
        `An eclipse lands on your natal ${point}. Eclipses accelerate things already in motion: a door you were already near opens or closes quickly. Your job is to stay honest, not to steer.`,
        `Eclipses don\'t knock politely: they show up. Today\'s falls on your ${point}, which makes the shift personal rather than cosmic. What leaves was leaving. What arrives was coming.`,
        `The eclipse sits on your ${point}. Expect news, a message, or a moment that moves a storyline forward by several chapters.`,
        `Your ${point} catches an eclipse beam. The next six weeks carry extra weight: small decisions land harder than usual.`,
        `A fated angle opens between the sky and your ${point}. Eclipses clear and reveal at the same time. Let both happen.`,
        `The sky touches your ${point} at an eclipse point. Keep your calendar light if you can: the current is doing the driving this week.`,
      ]);
    }

    case 'jupiter_opportunity':
      return ht
        ? pick([
          `Jupiter is widening the room in your ${ht.area} zone. Jupiter only sits on a sensitive point for a few weeks at a time: the opportunity in this area of your life is time-bound. Say yes if it scares you slightly.`,
          `Doors open in ${ht.personal}. Jupiter doesn\'t linger here long: the window closes whether you use it or not.`,
          `Luck flows toward your ${ht.area} zone right now. Small ask, bigger yes than usual: that\'s the Jupiter signature.`,
          `A Jupiter blessing sits on your ${ht.area}. Pitch the thing. Ask for the thing. The answer is more generous than you expect.`,
          `Growth energy lands in your ${ht.area}. The opportunity that feels slightly too big is the one to reach for.`,
        ])
        : 'Jupiter activates your chart. Luck and growth flow in your direction. The opportunity that appears now is bigger than it looks: take it.';

    case 'venus_love_window':
      return pick([
        'Venus activates your chart in the friendliest possible way. Your attractiveness (physical, social, creative) runs high. People are drawn in. If someone has been on your mind, this is the window.',
        'Love, beauty, and pleasure all get amplified under this sky. Venus is turning up your magnetism. Say yes to invitations. Wear the thing.',
        'Venus makes a warm pass through your chart today. Charm runs ahead of you into the room. Use the advantage.',
        'A soft pull from Venus today. Social warmth, romantic signal, aesthetic clarity, all three show up.',
        'Your personal weather is friendly today. Venus tilts the room in your direction without you having to work for it.',
        'A brief Venus window opens. Connection lands easier than usual. Reach out.',
      ]);

    case 'mars_caution_window': {
      const np = m.natal_point || '';
      return pick([
        `High-voltage energy hits your chart${np ? ` through your ${np}` : ''}. Mars fuels ambition or ignites conflict: same current, two outlets. Choose the outlet on purpose. A workout, a project, a hard conversation held well.`,
        `Mars runs hot in your chart today. Restlessness, irritability, a fast pulse, all side effects of the same fuel. Spend it on something that matters before it spends itself on something that doesn\'t.`,
        `Sharp edges in your chart this cycle${np ? `, landing on your ${np}` : ''}. Physical movement drains the pressure cleanly. Arguments don\'t.`,
        `Mars lights a fuse somewhere in your chart. The fuse burns whether you watch it or not: the question is what\'s on the other end.`,
        `Pressure rises${np ? ` through your ${np}` : ''}. Move it through your body or it moves through your mouth.`,
      ]);
    }

    case 'transit_conjunction_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return getConjunctionBody(tp, np, ht, tone);
    }

    case 'transit_opposition_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return pick([
        `${tp} opposes your natal ${np}. Whatever someone else sets off in you today, look for where you do the same thing. The person getting under your skin is the one to listen to.`,
        `${tp} faces off with your ${np}. The pull between two things you want isn\'t a fork in the road: it\'s a balance point to find. Both truths at once.`,
        `${tp} stands across the chart from your ${np}. Something you carry shows up in someone else\'s face today, and you spot it in them before you spot it in yourself.`,
        `A polarity day. ${tp} and your ${np} pull in opposite directions: the integration happens when you stop picking sides.`,
        `${tp} opposite your ${np} surfaces the trade-off you\'ve been avoiding. Name it, and the pressure eases.`,
      ]);
    }

    case 'transit_square_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return pick([
        `${tp} squares your natal ${np}. Squares are uncomfortable because they require action, not insight. The friction is productive if you move with it.`,
        `Friction between ${tp} and your ${np}. Squares build character through pressure: the breakthrough waits on the far side of the discomfort.`,
        `${tp} catches your ${np} at a tense angle. The stuck place lights up. Whatever you have been circling around gets a deadline.`,
        `Square weather today. ${tp} grinds against your ${np} in a way that forces a choice you\'ve been deferring.`,
        `${tp} pushes against your ${np}. The tension is information: what\'s being asked for is small, specific, and overdue.`,
      ]);
    }

    case 'transit_trine_natal': {
      const tp = m.transit_planet || '?';
      const np = m.natal_point || '?';
      return pick([
        `${tp} harmonizes with your natal ${np}. Smooth, supportive current today: things move with less friction than usual. Use the open lane.`,
        `Easy energy between ${tp} and your ${np}. Trines are gifts that expire if unused. Walk through the open door.`,
        `${tp} trine your ${np} opens a favorable angle. Nothing magical arrives on its own, but effort you spend today travels further.`,
        `A tailwind day. ${tp} supports your ${np} in the background, making normally hard things easier than expected.`,
        `${tp} in smooth contact with your ${np}. The sky is on your side today. That\'s the whole forecast.`,
      ]);
    }

    case 'retrograde_station': {
      const planet = m.transit_planet || '?';
      const pVoice = PLANET_VOICE[planet]?.[tone] || planet;
      return pick([
        `${planet} stations retrograde. Everything to do with ${pVoice} enters a review phase. Revisit, reflect, refine: new launches can wait for the station-direct.`,
        `${planet} appears to move backward starting today. Less a setback than a second-chance at what you missed the first time.`,
        `${planet} changes direction in your sky. The slowdown around ${pVoice} is the point, not the problem.`,
        `Retrograde station for ${planet}. Forward motion pauses; inward motion picks up.`,
        `${planet} reverses today. Everything connected to ${pVoice} enters a revisiting period: old conversations, unfinished business, second looks.`,
      ]);
    }

    default:
      return 'A shift activates your chart. Open the app for the specifics on what the sky is touching today.';
  }
}

// ═══════════════════════════════════════════════════════════════════
// Long Body — expanded in-app view with house context
// ═══════════════════════════════════════════════════════════════════

function generateLongBody(alert: CosmicAlert, tone: AlertTone): string {
  const m = alert.metadata || {};
  const house = m.natal_house || m.moon_house || m.house;
  const ht = house ? HOUSE_THEMES[house] : null;

  const shortBody = alert.short_body || generateShortBody(alert, tone);
  let longBody = shortBody;

  if (ht) {
    longBody += `\n\nThis transit activates your ${ordinal(house)} house: the zone of ${ht.personal}. Everything related to ${ht.keywords} is getting cosmic attention right now.`;
  }

  if (m.orb !== undefined) {
    if (m.orb < 1) {
      longBody += '\n\nThis aspect is exact: you are in the peak intensity window. What you feel today is the core of this transit.';
    } else if (m.orb < 3) {
      longBody += '\n\nThis aspect is close to exact: you are well within the intensity zone. The effects are active and building.';
    } else {
      longBody += '\n\nThis aspect is building. The energy is growing but hasn\'t peaked yet. Start paying attention to the themes.';
    }
  }

  if (m.transit_sign) {
    longBody += ` The transiting planet is moving through ${m.transit_sign}, coloring this energy with ${getSignFlavor(m.transit_sign)}.`;
  }

  return longBody;
}

// ═══════════════════════════════════════════════════════════════════
// Action Advice — practical, specific, tone-adjusted
// ═══════════════════════════════════════════════════════════════════

function generateActionAdvice(alert: CosmicAlert, tone: AlertTone): string {
  const m = alert.metadata || {};

  switch (alert.event_type) {
    case 'saturn_return_peak':
      return pick([
        'Make the decision you have been circling. Saturn rewards the honest answer and charges interest on deferred ones. Whatever you commit to today sets the tone for the next 29 years.',
        'Cut one thing that you already know is not working. Just one. Saturn Return narrows your life down to what deserves your weight.',
        'Put your name to something publicly: a commitment, a title, a boundary. Saturn makes commitments stick. Use that.',
        'Write down what this cycle cost you and what it built. Both columns matter. Saturn records both.',
        'Have the uncomfortable conversation you have been rehearsing for months. The rehearsal phase is over.',
        'Choose the hard version over the convenient one. On Saturn\'s ledger, only the hard version counts.',
      ]);
    case 'saturn_return_approaching':
      return pick([
        'Start the audit early. Career, relationships, habits, which ones are genuine and which ones are just comfortable? Facing it voluntarily costs less than having Saturn force it.',
        'Use the lead time. Saturn telegraphs. The months before the peak are when small course-corrections are cheap.',
        'Pick the question you have been avoiding and sit with it this week. One question, answered honestly, saves months of Saturn pressure.',
        'Begin closing the loops you left open in your twenties. Unfinished business becomes Saturn\'s first item on the agenda.',
        'Write down the version of your life you said yes to by default. Decide if you still mean it.',
      ]);
    case 'full_moon_house':
      return pick([
        'Hold off on major moves until morning. The Full Moon is for noticing, not deciding: clarity arrives with sunlight.',
        'Journal what comes up tonight. Full Moon feelings carry the messages your logical mind has been screening out. Capture them before they\'re filed away again.',
        'Have the conversation the Full Moon is asking for, but keep it brief. What\'s revealed tonight doesn\'t need a three-hour treatment.',
        'Let yourself feel the full size of what you\'re feeling for one night. Full Moons reward the people who stop managing and start witnessing.',
        'Say the thing out loud, to yourself, to a friend, to a voice memo. Full Moons ask for language around what was previously unspoken.',
        'Take a long walk after dark. Moon light, quiet streets, and an honest inner sentence: that\'s the whole ritual.',
      ]);
    case 'new_moon_house':
      return pick([
        'Write down one intention for this area of your life. Be specific. \'I will start the project I have been avoiding\' moves further than \'I want to feel confident.\'',
        'Sit quietly and ask yourself what you actually want to begin. The New Moon is a seed. What gets planted tonight grows over the next six months.',
        'Send the first message, open the blank document, sketch the outline: the smallest possible first step is the one the New Moon amplifies.',
        'Pick a single private promise to yourself. New Moon intentions work better in the dark than on the announcement feed.',
        'Clear one thing from the space where this new chapter will live. A literal empty shelf makes a symbolic one.',
        'Set a reminder for six months from today. What you start tonight is meant to be checked on, not forgotten.',
      ]);
    case 'mercury_retrograde_start':
      return pick([
        'Back up your phone. Read important emails twice before you send. Pause on new contracts where you can. If an ex surfaces, sit with the urge before replying.',
        'Triple-check plans and confirmations this cycle. Mercury retrograde is a slowdown, not a curse: it asks for pace the world is not otherwise offering.',
        'Use the first week to re-read: old notes, old drafts, old messages you half-forgot. The treasure is usually in something you already wrote.',
        'Leave 20% more buffer on travel, tech, and conversations this cycle. The margin catches what the retrograde fumbles.',
        'Keep a running list of things that resurface: names, half-finished projects, stray questions. The list is the map for what this retrograde is actually for.',
        'Confirm in writing. What felt clear in conversation is exactly the thing that gets mis-remembered later.',
      ]);
    case 'mercury_retrograde_end':
      return pick([
        'Move forward on what was stuck. Send the email, make the call, sign the deal. The review period is over and what you learned during it is the advantage now.',
        'Ship the thing. Whatever got a second and third draft during the retrograde is sharper for it: stop polishing.',
        'Follow up on the thread that went quiet mid-retrograde. The timing is right again.',
        'Book the appointment, schedule the conversation, lock the date. Mercury direct rewards commitment.',
      ]);
    case 'eclipse_hit':
      return pick([
        'Keep your calendar light and your grip loose. Eclipses work on their own timeline: steering them rarely ends well.',
        'Let go of the exact shape you imagined for how this story ends. Eclipses rearrange the furniture; your job is to stay standing.',
        'Pay attention to what arrives and what exits this week without editorializing in real time. The meaning comes clearer in a month.',
        'Protect your sleep, your unstructured time, and your phone battery. Eclipse weeks reward being available to yourself.',
        'Watch for the dream, the coincidence, the name that shows up twice. Eclipses speak through signal, not argument.',
        'Resist the urge to announce a big decision this week. The sky is doing too much: let the dust settle before anyone signs anything.',
      ]);
    case 'jupiter_opportunity':
      return pick([
        'Say yes to the thing that feels slightly too big. Jupiter rewards the reach, not the prudence. This window closes whether or not you use it.',
        'Take the meeting. Apply for the role. Ask the person. Jupiter\'s tailwind only moves you if you are already leaning forward.',
        'Pitch at a size that makes you nervous. The negotiation margin is unusually wide right now.',
        'Follow up on the introduction you have been sitting on. Warm doors are extra warm in Jupiter weather.',
        'Book the trip, enroll in the course, send the cold email. Jupiter rewards horizon-expansion over optimization.',
        'Make the ask bigger than feels reasonable. The yes arrives more often than the math predicts in this window.',
      ]);
    case 'venus_love_window':
      return pick([
        'Dress like you want to be looked at. Reach out to someone you like. Accept the invitation. Your magnetism is doing half the work right now.',
        'Buy something beautiful for yourself. Tell someone sincerely that they look good. Plan the date. Venus rewards participants, not spectators.',
        'Send the message you\'ve been drafting. The room is warmer than usual: your yes-rate goes up.',
        'Take a long lunch, a slow coffee, a detour through a pretty street. Venus windows reward unhurried enjoyment.',
        'Make a kind gesture with no strategic purpose. Venus\'s currency is sincere generosity: it returns to you on a lag.',
      ]);
    case 'mars_caution_window':
      return pick([
        'Move your body before you move your mouth. Run, lift, clean something with fury. Mars needs a physical exit, if none is offered, it finds one through conflict.',
        'Channel it at a problem, not a person. Start the hard project, tackle the overdue task, have the assertive conversation on purpose.',
        'Pick one aggressive thing to finish today. Mars energy is wasted if it leaks through the edges: spend it cleanly on one target.',
        'If you are about to send the sharp message, save it to drafts and re-read in 90 minutes. Mars passes quickly.',
        'Identify the real source of the heat. The thing you\'re angry at is often not the thing that triggered you: trace it before you swing.',
      ]);
    case 'transit_conjunction_natal':
      return pick([
        'Pay attention to who shows up, what arrives, and what idea grips you today. A cycle is seeding itself: what germinates now has long roots.',
        'Name what you want out of this cycle before the sky decides for you. Conjunctions imprint on the intention you bring to them.',
        'Capture today in some form: a note, a photo, a voice memo. This moment is a reference point you will want to return to.',
        'Treat the day as an opening, not an event. The conjunction is the doorway; the next six months are the room.',
      ]);
    case 'transit_opposition_natal':
      return pick([
        'Find the middle ground without collapsing either pole. Oppositions resolve through integration, not picking a winner.',
        'Listen to the person who seems to be the obstacle today. They\'re carrying the missing half of the equation.',
        'Name the trade-off out loud. Oppositions ease the moment you stop pretending you can have both without cost.',
        'Do the compromise on paper first. Seeing the shape of \'both at once\' makes it easier to live.',
      ]);
    case 'transit_square_natal':
      return pick([
        'Take the one difficult action you\'ve been circling. Squares reward movement, not analysis: the friction shrinks once you commit.',
        'Walk toward the discomfort, briefly. A single honest step through it today beats another week of mental rehearsal.',
        'Pick the harder of the two choices on your desk. Squares mark the moment where the easy option stops being available anyway.',
        'Make a small, concrete commitment that forces the issue. Squares ease when the situation gets a deadline.',
      ]);
    case 'transit_trine_natal':
      return pick([
        'Use the open lane while it\'s open. Trines are gifts with a short shelf life: what felt natural today deserves your follow-through tomorrow.',
        'Ask for the thing. Send the pitch. Schedule the meeting. The current is with you; the work is showing up for it.',
        'Take the step that feels suspiciously easy. On trine days, the ease is accurate, not a trap.',
        'Cover ground. Make progress on the long-arc project. A trine day handled well is worth three ordinary ones.',
      ]);
    case 'retrograde_station':
      return pick([
        'Pause new launches in this area. Retrogrades are review seasons: revisit, revise, reconnect before you re-issue.',
        'Pull up the to-do from six months ago and see what still matters. Retrogrades surface unfinished business on purpose.',
        'Reach out to the person you lost touch with in this area. The door is unusually open right now.',
        'Re-read your own old work here. The thing you dismissed the first time may hold the answer now.',
      ]);
    default:
      return pick([
        'Open the app for the specifics. The sky is touching a natal point: your transits screen has the shape of what\'s active today.',
        'Check your chart page for the exact angle at play. A little context turns today from \'something is off\' into \'here\'s what\'s happening.\'',
        'Pull up the transits view. The current weather is personal to your chart, not the general sky.',
      ]);
  }
}

// ═══════════════════════════════════════════════════════════════════
// Public API — Hydrate alerts with copy
// ═══════════════════════════════════════════════════════════════════

/**
 * Fill in title, short_body, long_body, and action_advice for a CosmicAlert.
 * Mutates and returns the alert.
 */
export function hydrateAlertCopy(alert: CosmicAlert, tone: AlertTone = 'direct'): CosmicAlert {
  // Only generate if not already set (test harness pre-fills)
  if (!alert.title) {
    alert.title = generateTitle(alert, tone);
  }
  if (!alert.short_body) {
    alert.short_body = generateShortBody(alert, tone);
  }
  if (!alert.long_body) {
    alert.long_body = generateLongBody(alert, tone);
  }
  if (!alert.action_advice) {
    alert.action_advice = generateActionAdvice(alert, tone);
  }
  return alert;
}

/**
 * Hydrate an array of alerts with copy.
 */
export function hydrateAllAlertCopy(alerts: CosmicAlert[], tone: AlertTone = 'direct'): CosmicAlert[] {
  return alerts.map(a => hydrateAlertCopy(a, tone));
}

// ═══════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════

function ordinal(n: number | string): string {
  const num = typeof n === 'string' ? parseInt(n) : n;
  if (isNaN(num)) return `${n}`;
  const s = ['th', 'st', 'nd', 'rd'];
  const v = num % 100;
  return num + (s[(v - 20) % 10] || s[v] || s[0]);
}

function getSignFlavor(sign: string): string {
  const flavors: Record<string, string> = {
    Aries: 'urgency, boldness, and a need for speed',
    Taurus: 'slow determination, sensuality, and stubborn resolve',
    Gemini: 'mental agility, curiosity, and restless communication',
    Cancer: 'emotional depth, protectiveness, and intuition',
    Leo: 'warmth, pride, creative expression, and the need to be seen',
    Virgo: 'precision, analysis, humility, and a drive to fix things',
    Libra: 'diplomacy, aesthetic beauty, and relationship focus',
    Scorpio: 'intensity, depth, hidden power, and transformation',
    Sagittarius: 'optimism, adventure, philosophical search, and freedom',
    Capricorn: 'discipline, ambition, structure, and long-term thinking',
    Aquarius: 'originality, independence, humanitarian vision, and detachment',
    Pisces: 'sensitivity, compassion, spiritual yearning, and dissolving boundaries',
  };
  return flavors[sign] || 'its unique energy';
}

function getConjunctionBody(
  transitPlanet: string,
  natalPoint: string,
  houseTheme: { area: string; keywords: string; personal: string } | null,
  tone: AlertTone,
): string {
  // Specific planet-to-planet conjunctions — deeply personal
  const specific: Record<string, string[]> = {
    'Jupiter_Sun': [
      'A yearlong expansion of your core self is underway. Confidence rises, invitations multiply, and people read you as larger than you have been. This window does not repeat for twelve years: meet it by actually trying.',
      'Jupiter meets your Sun: the green-light transit. Everything you attempt while this aspect is live gets Jupiter\'s blessing: bigger, bolder, luckier than usual. The catch is that it only amplifies effort, not wishes.',
      'Your Sun picks up a year of Jupiter\'s signature: scale, visibility, and opportunities arriving at odd angles. Reach above your usual ceiling. The reach itself is what Jupiter rewards.',
      'A twelve-year high point for identity, ambition, and reputation. Jupiter lands on your Sun once in that cycle: it expands whichever version of you you choose to feed.',
    ],
    'Jupiter_Moon': [
      'Emotional abundance and inner expansion move through you. Intuition sharpens, the heart feels roomier, and kindness finds you without being asked for. Receive, for once.',
      'Jupiter widens your Moon\'s territory. You feel more generous and more optimistic, and you let people in more easily. Lean into what opens, because this does not come around often.',
      'Your inner weather turns mild and fertile. Old emotional drought gets rained on. Let the garden do what it wants to do.',
      'Jupiter on the Moon makes feelings feel bigger and less dangerous at the same time. Good week to tell someone something you have been keeping small.',
    ],
    'Jupiter_Venus': [
      'Love and beauty widen in your life. Relationships deepen, attraction intensifies, and your aesthetic instincts sharpen. If you have been waiting for more love, the door is the kind that opens slightly and then all at once.',
      'Jupiter meets your Venus. Social luck, financial softness, and romantic warmth all cluster around the same window. Accept the invitations; buy the beautiful thing within reason.',
      'A rare Venus-Jupiter signature activates in your chart. The room tilts in your favor for a few weeks: pleasure, connection, and unexpected generosity find each other.',
      'Your charm runs wider than usual. Jupiter expands what Venus already did well. Whatever you love this week loves you back a little louder.',
    ],
    'Saturn_Sun': [
      'Saturn meets your Sun. The test is specific: are you living as the person you claim to be? The authority you earn under this aspect stays with you permanently.',
      'A reality check lands on your identity. Saturn on the Sun asks whether you are rising to the version of yourself you sketched, or coasting on an earlier draft.',
      'Your sense of self is being weighed rather than punished. Take on the responsibility you have been eyeing. Earned authority is the Saturn-Sun paycheck.',
      'The Sun-Saturn cycle builds spine. Expect ambition, fatigue, and a clarifying confrontation with your own standards, in roughly that order.',
    ],
    'Saturn_Moon': [
      'Your emotional world gets a Saturn audit. Feelings you have postponed start asking for appointments. Heaviness now often reads as foundation-setting later.',
      'Saturn meets your Moon. The inner climate turns cool, quiet, more adult. Solitude becomes unusually productive. Reach out for one honest conversation and let the rest be slow.',
      'A temporary compression of the heart. Saturn is reinforcing the floor your emotions stand on: the process feels like scarcity and builds like structure.',
      'Your Moon under Saturn\'s hand asks for fewer commitments and better ones. Prune the emotional calendar to what is real.',
    ],
    'Pluto_Sun': [
      'A deep identity transformation is underway. The person who entered this transit is not the one who exits it. Pluto dismantles what is no longer true: cooperating with that is easier than resisting.',
      'Pluto conjuncts your Sun. A slow, thorough rebuild of the self begins. Something in your life has to compost so something truer can grow in the same soil.',
      'Your Sun meets the longest, heaviest planetary signature available. Power dynamics shift: inside you first, then around you. Expect to outgrow rooms that used to fit.',
      'Pluto-Sun is the quiet earthquake. Little breaks at once; a lot breaks over several years. Keep your hands loose and your ego honest.',
    ],
    'Pluto_Moon': [
      'Deep emotional excavation is in progress. Pluto on the Moon surfaces unconscious patterns, family inheritances, and feelings buried years ago. Uncomfortable, and the kind of discomfort that actually heals.',
      'Pluto meets your Moon. Your inner world is being rebuilt from the foundation. Old emotional reflexes get dredged up so they can finally stop running the show.',
      'The hidden rooms of your inner life have the lights turned on. Pluto does not negotiate about which rooms. Walk through each as it opens.',
      'An emotional transformation that lasts far longer than the transit itself. The feelings showing up now are old ones becoming findable.',
    ],
    'Uranus_Sun': [
      'A sudden awakening hits your identity. Something unexpected shakes your sense of self: a revelation, a rupture, a refusal to keep pretending. Your life may look significantly different in six months.',
      'Uranus electrifies your Sun. You are waking up to who you actually are, and it may not match who others expect you to be. The liberation is messy and necessary.',
      'Uranus jolts the Sun into its real shape. Predictability ends in one specific area of your life. Whatever breaks here was already asking to be replaced.',
      'A lightning-strike transit for identity. Expect a surprise that clarifies more than it destabilizes, even if it feels like both at first.',
    ],
    'Uranus_Moon': [
      'Emotional breakthroughs and surprises arrive. Your inner world is being shaken loose from patterns you thought were permanent. Something you assumed was fixed turns out to be optional.',
      'Uranus disrupts your Moon: your emotional reflexes are being rewired. Old comforts may suddenly feel suffocating; new ones appear in unlikely corners.',
      'Your inner life destabilizes in the direction of more honesty. Uranus-Moon rarely breaks what was working, but it is unflinching about what was not.',
      'A restless current moves through your feelings. Follow it without explaining it yet: the shape of the new emotional life clarifies later.',
    ],
    'Neptune_Sun': [
      'The boundaries of self soften. You may not know who you are right now, and that is the mechanism, not the malfunction. Neptune on the Sun dissolves a version of the ego so something more soulful can surface.',
      'Neptune meets your Sun. Identity thins, creativity heightens, and the line between you and the world gets more permeable. Often confusing, often transcendent, usually both in the same week.',
      'A years-long fog rolls in around the self. Art, dream, imagination, and meaning become more reliable navigational tools than ambition under this aspect.',
      'Neptune on the Sun is slow and strange. Ego-maps stop matching the territory; soul-signals get stronger. Trust more than you can see.',
    ],
    'Neptune_Moon': [
      'Intuition is operating at a louder-than-usual volume. Dreams vivid, emotions transparent, feelings arriving ahead of their events. The challenge is sorting real signal from wishful thinking.',
      'Neptune conjuncts your Moon. Emotional sensitivity runs high and porous. Protect your energy, make art, keep a dream journal: a psychic opening is in progress.',
      'Your inner world turns oceanic. Compassion widens; discernment blurs. Slow down enough to check what is yours and what you picked up from the room.',
      'A long soft transit for the heart. Feelings that used to have edges lose them temporarily: creativity and empathy go up, decisiveness goes down.',
    ],
  };

  const key = `${transitPlanet}_${natalPoint}`;
  if (specific[key]) return pick(specific[key]);

  if (houseTheme) {
    return pick([
      `${transitPlanet} merges with your natal ${natalPoint} in your zone of ${houseTheme.personal}. A potent seeding moment. What begins here carries unusual staying power.`,
      `${transitPlanet} conjuncts your ${natalPoint}. The area of ${houseTheme.area} is being initiated with fresh current. Notice what arrives today: it matters more than it looks.`,
      `The zone of ${houseTheme.personal} gets a direct hit from ${transitPlanet}. A cycle opens here. Small moves land with outsized weight.`,
      `A conjunction lights up ${houseTheme.area} through your ${natalPoint}. The new thread introducing itself today is the one worth tracking.`,
    ]);
  }

  return pick([
    `${transitPlanet} conjuncts your natal ${natalPoint}. A new cycle opens in this area of your life. What seeds now will show its shape over time.`,
    `A fresh chapter begins where ${transitPlanet} meets your ${natalPoint}. The first line of the chapter is being written today: pay attention to who is writing it.`,
    `${transitPlanet} sits on your ${natalPoint}. Cycles that begin at a conjunction tend to last as long as the planet takes to return. Worth a note in the journal.`,
  ]);
}
