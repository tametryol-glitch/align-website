// Cron endpoint — fills Align Daily's video queue for the next 48 hours
// (6 a day). The database job 'align-publish-scheduled-posts' publishes each row
// when its time comes. Safe to run again: filled times are left alone.
//
//   GET /api/cron/video-posts  (header Authorization: Bearer <CRON_SECRET>)

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { TOPICS, caption, openSlots, parseFeed, rank, topicFor, type Topic, type Video } from '@/lib/videoPicks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const ALIGN_DAILY = 'b15846d4-48db-42b2-bdfd-04abe3ff15d6';

async function feed(channel: string): Promise<Video[]> {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`, { cache: 'no-store' });
    return res.ok ? parseFeed(await res.text()) : [];
  } catch {
    return [];
  }
}

const embeddable = async (id: string) => {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://youtu.be/${id}`, { cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
};

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });

  const { data: rows, error } = await db.from('scheduled_posts').select('publish_at, content')
    .order('publish_at', { ascending: false }).limit(1000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const now = Date.now();
  const used = new Set((rows ?? []).flatMap((r) => r.content.match(/(?<=youtu\.be\/)[\w-]{11}/) ?? []));
  const slots = openSlots(now, (rows ?? []).map((r) => Date.parse(r.publish_at)));
  const feeds = new Map<string, Video[]>();
  const added: { publish_at: string; user_id: string; content: string }[] = [];
  const empty: string[] = [];

  const pick = async (topic: Topic): Promise<Video | null> => {
    const videos: Video[] = [];
    for (const c of topic.channels) {
      if (!feeds.has(c)) feeds.set(c, await feed(c));
      videos.push(...feeds.get(c)!);
    }
    for (const v of rank(topic, videos, used, now)) {
      if (await embeddable(v.id)) return v;
    }
    return null;
  };

  for (const slot of slots) {
    // If this slot's topic has nothing new, take the next topic that does.
    const first = TOPICS.indexOf(topicFor(slot));
    let filled = false;
    for (let i = 0; i < TOPICS.length && !filled; i++) {
      const topic = TOPICS[(first + i) % TOPICS.length];
      const video = await pick(topic);
      if (!video) continue;
      used.add(video.id);
      added.push({ publish_at: slot, user_id: ALIGN_DAILY, content: caption(topic, video, Math.floor(Date.parse(slot) / 86_400_000)) });
      filled = true;
    }
    if (!filled) empty.push(slot);
  }

  if (added.length) {
    const { error: insertError } = await db.from('scheduled_posts').insert(added);
    if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });
  }
  return NextResponse.json({ added: added.length, empty: empty.length });
}
