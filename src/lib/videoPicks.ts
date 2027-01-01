// Chooses the YouTube videos Align Daily posts each day. Source: each channel's
// public RSS feed (newest 15 uploads with view counts); no API key needed.
// To change what gets posted, edit TOPICS.

export interface Topic {
  key: string;
  hooks: string[];
  channels: string[];
  /** Only titles matching this, for channels that cover many subjects. */
  match?: RegExp;
  /** Only videos newer than this many days. */
  maxAgeDays: number;
}

export interface Video { id: string; title: string; channel: string; published: number; views: number }

export const TOPICS: Topic[] = [
  { key: 'news', maxAgeDays: 2, channels: ['UC16niRr50-MSBwiO3YDb3RA', 'UCNye-wNBqNL5ZzHSJj3l8Bg'],
    hooks: ['Catch up on the world in a few minutes.', 'What is the world talking about?', 'Worth knowing today.'] },
  { key: 'manifest', maxAgeDays: 60, channels: ['UC48MclMZIY_EaOQwatzCpvw'],
    hooks: ['What are you calling in? Start here.', 'Your next chapter might begin with this.', 'Set your intention, then press play.'] },
  { key: 'aliens', maxAgeDays: 365, channels: ['UCK-SilN5e8UIZ-5mdj1igqA', 'UCsXVk37bltHxD1rDPwtNM8Q', 'UC9MAhZQQd9egwWCxrwSIsJQ'],
    match: /alien|ufo|ancient|space|universe|planet|galaxy|cosmos|mars|moon/i,
    hooks: ['Are we really alone?', 'Look up, then watch this.', 'This one will keep you wondering.'] },
  { key: 'astrology', maxAgeDays: 30, channels: ['UCfKTTU7BQvBd3mpRoTk95kw', 'UCKJ08TgPdcW4as_pfY4Dauw', 'UCTIwFVARPZI9wNvl1ci9vIA'],
    hooks: ['The sky has something to say.', 'Is this your transit?', 'See what the stars are stirring up.'] },
  { key: 'numerology', maxAgeDays: 90, channels: ['UCfT5cIBFe3cXlT1_B9m76ww'],
    hooks: ['What are your numbers telling you?', 'Count yourself in.', 'Your month, by the numbers.'] },
  { key: 'mediumship', maxAgeDays: 90, channels: ['UCEUepocctBznr1ugpKRq6Lg', 'UCuulUz5sIdikcX8F5mbP2YA'],
    hooks: ['Could someone be reaching out?', 'A conversation about the other side.', 'Do you believe?'] },
  { key: 'esoteric', maxAgeDays: 180, channels: ['UCoydhtfFSk1fZXNRnkGnneQ', 'UC4Fvg0gqG0Q8Lrckt6pD6rA', 'UCs-x2QivT6Sh-ngcvXr0DdQ'],
    hooks: ['Open the hidden book.', 'Old wisdom, fresh eyes.', 'How deep do you want to go?'] },
  { key: 'music', maxAgeDays: 120, channels: ['UCXs4k986CY3jHkJ8XfOataQ', 'UC4Kb9oIZJQbOyrcE-ukV47w', 'UCqmySN3TAE85UYEslhd_K7A'],
    hooks: ['Headphones on. Breathe.', 'Let this carry the day away.', 'A calm corner, just for you.'] },
  { key: 'theories', maxAgeDays: 120, channels: ['UCIFk2uvCNcEmZ77g0ESKLcQ', 'UCpFFItkfZz1qz5PpHpqzYBw'],
    hooks: ['A theory to chew on. You decide.', 'Down the rabbit hole we go.', 'Fact, fiction or somewhere between?'] },
  { key: 'dating', maxAgeDays: 120, channels: ['UC9HGzFGt7BLmWDqooUbWGBg', 'UCbk_QsfaFZG6PdQeCvaYXJQ'],
    match: /love|relationship|dating|date|partner|marriage|single|breakup|ex\b|attract/i,
    hooks: ['Love question? Watch this.', 'Before your next date, press play.', 'Does this sound like your love life?'] },
  { key: 'tech', maxAgeDays: 45, channels: ['UCMiJRAwDNSNzuYeN2uWa0pA', 'UCHnyfMqiRRG1u-2MsSQLbXA'],
    hooks: ['The future showed up early.', 'Wait until you see this.', 'Curious minds, this one is yours.'] },
  { key: 'travel', maxAgeDays: 90, channels: ['UCEtkDdEZ0D8BiYnDRIHqYnQ', 'UCDQ0pYBbR3rGWnn-BZJ9lXA', 'UCe8G9fApuCUh7dQr95UWhag'],
    hooks: ['Where would you go first?', 'Add this one to your wish list.', 'A trip without leaving your seat.'] },
];

/** Posts go out under the app's name unreviewed, so distressing or explicit titles are skipped. */
const SKIP = /\b(dead|death toll|die[sd]?|dying|kill\w*|murder\w*|war|attack\w*|shoot\w*|shot|bomb\w*|massacre|rape\w*|abuse\w*|suicide|porn\w*|sex\w*|nsfw|fuck\w*|shit\w*)\b|#shorts|\blive\b|livestream|marathon|full broadcast/i;

/** 7 AM to 10 PM Nassau, as hours after 00:00 UTC. */
const SLOT_HOURS = [12, 15, 18, 21, 24, 27];

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function parseFeed(xml: string): Video[] {
  return xml.split('<entry>').slice(1).flatMap((entry) => {
    const pick = (re: RegExp) => entry.match(re)?.[1] ?? '';
    if (/href="[^"]*\/shorts\//.test(entry)) return [];
    const id = pick(/<yt:videoId>([\w-]{11})<\/yt:videoId>/);
    const title = unescape(pick(/<title>([^<]*)<\/title>/)).trim();
    if (!id || !title) return [];
    return [{
      id, title,
      channel: unescape(pick(/<name>([^<]*)<\/name>/)),
      published: Date.parse(pick(/<published>([^<]*)<\/published>/)),
      views: Number(pick(/views="(\d+)"/)) || 0,
    }];
  });
}

/** Eligible videos for a topic, most viewed first. */
export function rank(topic: Topic, videos: Video[], used: Set<string>, now: number): Video[] {
  return videos
    .filter((v) => !used.has(v.id)
      && now - v.published <= topic.maxAgeDays * 86_400_000
      && !SKIP.test(v.title)
      && !/[\u0370-\u1FFF\u3040-\uD7FF]/.test(v.title) // non-Latin scripts
      && (!topic.match || topic.match.test(v.title)))
    .sort((a, b) => b.views - a.views);
}

/** Empty posting times in the next 48 hours. */
export function openSlots(now: number, taken: number[]): string[] {
  const day = Math.floor(now / 86_400_000) * 86_400_000;
  const busy = new Set(taken);
  return [-1, 0, 1, 2]
    .flatMap((d) => SLOT_HOURS.map((h) => day + d * 86_400_000 + h * 3_600_000))
    .filter((t) => t > now && t <= now + 48 * 3_600_000 && !busy.has(t))
    .sort((a, b) => a - b)
    .map((t) => new Date(t).toISOString());
}

/** News leads each day; the other topics take turns. */
export function topicFor(slot: string): Topic {
  const t = Date.parse(slot) - 12 * 3_600_000;
  const day = Math.floor(t / 86_400_000);
  const index = Math.round((t - day * 86_400_000) / (3 * 3_600_000));
  if (index === 0) return TOPICS[0];
  const others = TOPICS.slice(1);
  return others[(day * (SLOT_HOURS.length - 1) + index - 1) % others.length];
}

export const caption = (topic: Topic, v: Video, day: number) =>
  `${topic.hooks[day % topic.hooks.length]}\n${v.title} (${v.channel})\n\nhttps://youtu.be/${v.id}`;
