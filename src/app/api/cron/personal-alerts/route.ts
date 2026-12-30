// Cron endpoint — personal cosmic alerts, friend transit alerts and the cosmic
// event notice. These used to be created by each phone when the app was opened,
// so they only arrived then. Runs every 10 minutes.
//
//   GET /api/cron/personal-alerts  (header Authorization: Bearer <CRON_SECRET>)
//
// Each member gets, in their own local time, at most one of each per day:
//   09-11 their cosmic alert, 12-14 the sky event, 17-19 a friend transit.
//
// Delivery is the usual pattern: ONE row in `notifications`, and the push
// trigger does the rest.
//
// SWITCH: nothing is sent until the personal_alert_state table exists
// (supabase-migration-notification-delivery.sql). The same file stops older
// app builds from creating these rows, so the two never double up.

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveTimezoneOffset } from '@/lib/timezoneOffset';
import { detectCosmicEvents, type CosmicEvent } from '@/lib/cosmicEvents';
import { generateCosmicAlerts } from '@/lib/personalAlerts/generator';
import { hydrateAllAlertCopy } from '@/lib/personalAlerts/copy';
import { findFriendTransits, type Friend } from '@/lib/personalAlerts/friendTransits';
import {
  frenchAlertTitle, frenchEventCountTitle, frenchEventTitle, frenchFriendTitle, isFrench,
} from '@/lib/personalAlerts/titlesFr';
import {
  DEFAULT_COSMIC_PREFS, cooldownFor, localTime, pickCosmicAlert, prune, slotForHour, zoneFromLongitude,
  type CosmicPrefs, type Slot,
} from '@/lib/personalAlerts/rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_PER_RUN = 150;
/** New natal charts computed per run (one ephemeris API call each). */
const MAX_NEW_CHARTS = 50;
const CONCURRENCY = 6;
const PAGE = 1000;
const IN_CHUNK = 150;

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY');
  // Never let Next.js cache database reads: a stale "already sent" record makes
  // the same alert go out again on every run.
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}

async function readAll(db: SupabaseClient, table: string, columns: string, filter?: (q: any) => any): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    let query: any = db.from(table).select(columns);
    if (filter) query = filter(query);
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

async function readByIds(db: SupabaseClient, table: string, columns: string, idColumn: string, ids: string[]): Promise<any[]> {
  const rows: any[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    rows.push(...await readAll(db, table, columns, (q) => q.in(idColumn, ids.slice(i, i + IN_CHUNK)).order(idColumn)));
  }
  return rows;
}

const byKey = (rows: any[], key: string) => new Map<string, any>(rows.map((r) => [r[key], r]));

async function fetchNatal(profile: any): Promise<any[]> {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new Error('Missing NEXT_PUBLIC_API_URL');
  const { offset, label } = resolveTimezoneOffset(
    profile.timezone, profile.longitude, profile.birth_date, profile.birth_time, profile.latitude,
  );
  const res = await fetch(`${base}/charts/natal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: '', location: '',
      date: profile.birth_date,
      time: profile.birth_time || '12:00',
      latitude: profile.latitude,
      longitude: profile.longitude,
      timezone: profile.timezone || label,
      tz_offset: offset,
      house_system: 'Whole Sign',
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`natal ${res.status}`);
  const data = await res.json();
  const signs = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
  const planets = (Array.isArray(data?.positions) ? data.positions : []).map((p: any) => {
    const lon = p.longitude ?? 0;
    return {
      name: p.name,
      longitude: Math.round(lon * 100) / 100,
      sign: signs[Math.floor(lon / 30) % 12],
      degree: Math.round((lon % 30) * 100) / 100,
      house: p.house || 1,
    };
  });
  if (!planets.length) throw new Error('natal returned no positions');
  return planets;
}

/** Events active at any time during today (the exact-moon window is only hours long). */
function eventsToday(now: Date): CosmicEvent[] {
  const day = now.toISOString().slice(0, 10);
  const events = new Map<string, CosmicEvent>();  // by title
  for (const hour of ['00', '06', '12', '18']) {
    for (const event of detectCosmicEvents(new Date(`${day}T${hour}:00:00Z`))) events.set(event.title, event);
  }
  return Array.from(events.values());
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 });
  }
  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();
  const counts = { reachable: 0, due: 0, deferred: 0, cosmic: 0, event: 0, friend: 0, nothingToSend: 0, newCharts: 0, alreadySent: 0, failed: 0 };
  const failures: string[] = [];

  try {
    const db = getAdminClient();

    const probe = await db.from('personal_alert_state').select('user_id').limit(1);
    if (probe.error) {
      return NextResponse.json({ ok: true, enabled: false, reason: probe.error.message });
    }

    // Everyone a push can actually reach.
    const devices = await readAll(db, 'push_devices', 'user_id', (q) => q.eq('is_active', true).order('id'));
    const browsers = await readAll(db, 'push_subscriptions', 'user_id', (q) => q.order('id'));
    const reachable = Array.from(new Set<string>([...devices, ...browsers].map((r) => r.user_id)));
    counts.reachable = reachable.length;

    const profiles = byKey(await readByIds(db, 'profiles',
      'id, birth_date, birth_time, latitude, longitude, timezone', 'id', reachable), 'id');
    const deviceZones = byKey(await readByIds(db, 'user_device_timezones', 'user_id, timezone', 'user_id', reachable), 'user_id');
    const cosmicRows = byKey(await readByIds(db, 'user_cosmic_notification_preferences', 'user_id, preferences', 'user_id', reachable), 'user_id');
    const briefRows = byKey(await readByIds(db, 'daily_brief_prefs', 'user_id, timezone', 'user_id', reachable), 'user_id');
    const states = byKey(await readByIds(db, 'personal_alert_state', '*', 'user_id', reachable), 'user_id');
    const settings = byKey(await readByIds(db, 'user_settings', 'user_id, language', 'user_id', reachable), 'user_id');

    const events = eventsToday(now);
    const sentOn: Record<Slot, string> = { cosmic: 'cosmic_on', event: 'event_on', friend: 'friend_on' };

    const due: Array<{ id: string; slot: Slot; date: string }> = [];
    for (const id of reachable) {
      const profile = profiles.get(id);
      if (!profile) continue;
      const zones = [
        deviceZones.get(id)?.timezone,
        cosmicRows.get(id)?.preferences?.timezone,
        briefRows.get(id)?.timezone,
        String(profile.timezone || '').includes('/') ? profile.timezone : null,
        zoneFromLongitude(profile.longitude),
      ].filter(Boolean) as string[];
      let local: { date: string; hour: number } | null = null;
      for (const zone of zones) {
        local = localTime(now, zone);
        if (local) break;
      }
      if (!local) continue;
      const slot = slotForHour(local.hour);
      if (!slot) continue;
      if (slot === 'event' && events.length === 0) continue;
      if (states.get(id)?.[sentOn[slot]] === local.date) continue;
      due.push({ id, slot, date: local.date });
    }

    const batch = due.slice(0, MAX_PER_RUN);
    counts.due = due.length;
    counts.deferred = due.length - batch.length;
    let chartBudget = MAX_NEW_CHARTS;

    const handle = async (item: { id: string; slot: Slot; date: string }) => {
      const { id, slot, date } = item;
      const profile = profiles.get(id);
      const state = states.get(id) ?? {};
      const prefs: CosmicPrefs = { ...DEFAULT_COSMIC_PREFS, ...(cosmicRows.get(id)?.preferences ?? {}) };
      const update: Record<string, any> = { user_id: id, [sentOn[slot]]: date, updated_at: now.toISOString() };
      let notification: { type: string; title: string; body: string; data: Record<string, any> } | null = null;

      const { data: np } = await db.from('notification_preferences').select('cosmic_alerts').eq('user_id', id).maybeSingle();
      const allowed = prefs.enabled && np?.cosmic_alerts !== false;
      const french = isFrench(settings.get(id)?.language);

      if (allowed && slot === 'cosmic') {
        if (!profile.birth_date || profile.latitude == null || profile.longitude == null) {
          counts.nothingToSend++;
        } else {
          const natalKey = [profile.birth_date, profile.birth_time, profile.latitude, profile.longitude, profile.timezone].join('|');
          let natal = state.natal_key === natalKey ? state.natal : null;
          if (!natal) {
            if (chartBudget <= 0) { counts.deferred++; return; }  // retried next run
            chartBudget--;
            natal = await fetchNatal(profile);
            counts.newCharts++;
            update.natal = natal;
            update.natal_key = natalKey;
          }
          const history = { delivered: state.delivered ?? {}, transitLast: state.transit_last ?? {} };
          const alerts = hydrateAllAlertCopy(generateCosmicAlerts(natal, id, 3, prefs.frequency), prefs.tone);
          const alert = pickCosmicAlert(alerts, prefs, history, now);
          if (alert) {
            const transitKey = cooldownFor(alert)?.key;
            update.delivered = prune({ ...history.delivered, [alert.id]: now.getTime() }, 90, now);
            if (transitKey) update.transit_last = prune({ ...history.transitLast, [transitKey]: now.getTime() }, 60, now);
            notification = {
              type: 'system',
              title: french ? frenchAlertTitle(alert) : alert.title,
              body: alert.short_body,
              // long_body etc. let the detail screen show exactly this alert.
              data: {
                cosmic_alert: true,
                alert_id: alert.id,
                event_type: alert.event_type,
                category: alert.category,
                deep_link: alert.deep_link_target,
                importance: alert.importance_score,
                long_body: alert.long_body,
                action_advice: alert.action_advice,
                metadata: alert.metadata,
                peak_time: alert.peak_time,
                start_time: alert.start_time,
                end_time: alert.end_time,
              },
            };
          }
        }
      }

      if (allowed && slot === 'event') {
        const seen: Record<string, number> = state.event_sent ?? {};
        // By title: the exact-moon window can straddle midnight and give one
        // moon two dated ids.
        const fresh = events.filter((e) => !seen[e.title]);
        if (fresh.length) {
          const sentNow = Object.fromEntries(fresh.map((e) => [e.title, now.getTime()]));
          update.event_sent = prune({ ...seen, ...sentNow }, 30, now);
          notification = {
            type: 'system',
            title: fresh.length === 1
              ? (french ? frenchEventTitle(fresh[0]) : fresh[0].title)
              : (french ? frenchEventCountTitle(fresh.length) : `${fresh.length} new cosmic events today`),
            body: fresh.length === 1
              ? `${fresh[0].description.slice(0, 200)}...`
              : fresh.map((e) => (french ? frenchEventTitle(e) : e.title)).join(' · '),
            data: { kind: 'cosmic_event', event_ids: fresh.map((e) => e.id), deep_link: '/social/feed' },
          };
        }
      }

      if (allowed && slot === 'friend') {
        const { data: rows, error } = await db.from('friendships')
          .select('user_id, friend_id').eq('status', 'accepted').or(`user_id.eq.${id},friend_id.eq.${id}`);
        if (error) throw new Error(`friendships: ${error.message}`);
        const friendIds = Array.from(new Set((rows ?? []).map((r: any) => (r.user_id === id ? r.friend_id : r.user_id))));
        const friendRows = await readByIds(db, 'profiles', 'id, display_name, sun_sign', 'id', friendIds as string[]);
        const friends: Friend[] = friendRows.map((f: any) => ({ id: f.id, name: f.display_name || 'Your friend', sunSign: f.sun_sign }));
        const sent = prune(state.friend_sent ?? {}, 7, now);
        const candidates = findFriendTransits(friends, now).filter((t) => !sent[t.key]);
        if (candidates.length) {
          // Rotate through friends instead of always starting with the first.
          const pick = candidates[Math.floor(Math.random() * candidates.length)];
          update.friend_sent = { ...sent, [pick.key]: now.getTime() };
          const title = french ? frenchFriendTitle(pick.data.planet, pick.data.friend_name) : pick.title;
          notification = { type: 'transit_alert', title, body: pick.body, data: pick.data };
        }
      }

      // Claim today's slot before sending. The database itself decides: the row
      // only updates if this slot has not been taken today, so a stale read or an
      // overlapping run can never send twice. Claiming first also means a failed
      // insert costs one missed alert instead of a repeat on every run.
      const { error: rowError } = await db.from('personal_alert_state')
        .upsert({ user_id: id }, { onConflict: 'user_id', ignoreDuplicates: true });
      if (rowError) throw new Error(`state row: ${rowError.message}`);
      const { data: claimed, error: claimError } = await db.from('personal_alert_state')
        .update(update)
        .eq('user_id', id)
        .or(`${sentOn[slot]}.is.null,${sentOn[slot]}.neq.${date}`)
        .select('user_id');
      if (claimError) throw new Error(`claim: ${claimError.message}`);
      if (!claimed?.length) { counts.alreadySent++; return; }

      if (notification) {
        const { error } = await db.from('notifications').insert({ user_id: id, ...notification });
        if (error) throw new Error(`insert: ${error.message}`);
        counts[slot]++;
      }
    };

    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, batch.length) }, async () => {
        while (next < batch.length) {
          const item = batch[next++];
          try {
            await handle(item);
          } catch (err: any) {
            counts.failed++;
            failures.push(`${item.id}: ${err?.message || String(err)}`);
          }
        }
      }),
    );

    return NextResponse.json({
      ok: counts.failed === 0, enabled: true, ...counts,
      failures: failures.slice(0, 10), processedAt: now.toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || String(err), ...counts }, { status: 500 });
  }
}
