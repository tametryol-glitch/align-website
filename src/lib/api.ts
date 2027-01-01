import { createClient as createSupabaseClient, SupabaseClient } from '@supabase/supabase-js';
import type { CityData } from '../data/worldCities';
import i18n from '../i18n';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://align-api-v2-production.up.railway.app/api/v1';

// Lazily-created public Supabase client for Learn CMS reads (anon key, RLS-safe).
let _learnSupabase: SupabaseClient | null = null;
function getLearnSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!_learnSupabase) {
    _learnSupabase = createSupabaseClient(url, key, { auth: { persistSession: false } });
  }
  return _learnSupabase;
}

/** Out of AI readings, said in the member's language. `status` lets callers tell it apart. */
function readingLimitError() {
  return Object.assign(new Error(i18n.t('aiAstrologer.noCredits', "You've used all your AI readings for this month.")), { status: 429 });
}

class AlignAPI {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
  }

  private async request(endpoint: string, options: RequestInit = {}, timeoutMs = 30000) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Unknown error' }));
        const detail = err?.detail;
        const body = typeof detail === 'string' ? detail
          : Array.isArray(detail) ? detail.map((d: any) => d.msg || d.message || '').join('; ')
          : detail?.message || 'Unknown error';
        throw new Error(`${res.status}: ${body}`);
      }
      return res.json();
    } catch (err: any) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        throw new Error(`Request timed out after ${timeoutMs / 1000}s`);
      }
      throw err;
    }
  }

  // Charts
  async getNatalChart(birthData: any) {
    return this.request('/charts/natal', { method: 'POST', body: JSON.stringify(birthData) });
  }

  async getPurposeSignature(data: any) {
    return this.request('/charts/purpose-signature', { method: 'POST', body: JSON.stringify(data) });
  }

  async getProgressedChart(data: any) {
    return this.request('/charts/progressed', { method: 'POST', body: JSON.stringify(data) });
  }

  // Transits
  async getCurrentTransits(birthData: any) {
    return this.request('/transits/current', { method: 'POST', body: JSON.stringify(birthData) });
  }

  async getTransitEvents(data: any) {
    return this.request('/transits/events', { method: 'POST', body: JSON.stringify(data) });
  }

  /** Transit Midpoint Radar: live hits, exact dates and readings for the Transits screen. */
  async getRadarScan(data: any) {
    return this.request('/radar/scan', { method: 'POST', body: JSON.stringify(data) });
  }

  /** Your Day: the progressed radar told as one story. Free members get the opening and the first chapters. */
  async getDayStory(data: any) {
    return this.request('/daystory/today', { method: 'POST', body: JSON.stringify(data) }, 90000);
  }

  async dayStoryFeedback(date: string, rating: 'happened' | 'partly' | 'didnt') {
    return this.request('/daystory/feedback', { method: 'POST', body: JSON.stringify({ date, rating }) });
  }

  async dayStoryPaywall(date: string) {
    return this.request('/daystory/paywall', { method: 'POST', body: JSON.stringify({ date }) });
  }

  /** House-ruler chain data for the hits you picked (no AI). */
  async getRadarChain(data: any) {
    return this.request('/radar/chain', { method: 'POST', body: JSON.stringify(data) }, 45000);
  }

  /** Streams the AI chain reading (paid tiers). Same SSE shape as streamAIInterpretation. */
  async streamRadarChainReading(data: any, onChunk: (text: string) => void, onDone: () => void) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const res = await fetch('/api/ai/radar-chain', { method: 'POST', headers, body: JSON.stringify(data) });
    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      let detail = errorText.substring(0, 200);
      try { detail = JSON.parse(errorText)?.detail || detail; } catch { /* plain text */ }
      if (res.status === 429) throw readingLimitError();
      throw new Error(`${res.status}: ${detail}`);
    }
    const reader = res.body?.getReader();
    if (!reader) throw new Error('No response body');
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.replace(/\r$/, '');
        if (!trimmed.startsWith('data: ')) continue;
        const raw = trimmed.slice(6);
        if (raw === '[DONE]') { onDone(); return; }
        try { onChunk(JSON.parse(raw)); } catch { onChunk(raw); }
      }
    }
    onDone();
  }

  async getUpcomingMoonPhases(count = 4) {
    return this.request(`/transits/upcoming-moon-phases?count=${count}`);
  }

  // Synastry
  async getSynastry(data: any) {
    return this.request('/synastry/aspects', { method: 'POST', body: JSON.stringify(data) });
  }

  async getComposite(data: any) {
    return this.request('/synastry/composite', { method: 'POST', body: JSON.stringify(data) }, 45000);
  }

  // Returns
  async getSolarReturn(data: any) {
    return this.request('/returns/solar', { method: 'POST', body: JSON.stringify(data) });
  }

  async getLunarReturn(data: any) {
    return this.request('/returns/lunar', { method: 'POST', body: JSON.stringify(data) });
  }

  // Readings
  async getStarseedAnalysis(birthData: any) {
    return this.request('/starseed/reading', { method: 'POST', body: JSON.stringify(birthData) });
  }

  // Deterministic soul-origin (stable across reloads; persisted server-side).
  async getStarseedOrigin(birthData: any, recalculate = false) {
    const qs = recalculate ? '?recalculate=true' : '';
    return this.request(`/starseed/origin${qs}`, { method: 'POST', body: JSON.stringify(birthData) });
  }

  // Current Star Activation — transient daily sky layer; never overwrites origin.
  async getStarseedActivation() {
    return this.request('/starseed/activation', { method: 'GET' });
  }

  async getNumerology(data: any) {
    return this.request('/numerology/reading', { method: 'POST', body: JSON.stringify(data) });
  }

  async getHumanDesign(birthData: any) {
    return this.request('/human-design/reading', { method: 'POST', body: JSON.stringify(birthData) });
  }

  async drawTarot(data: any) {
    return this.request('/tarot/draw', { method: 'POST', body: JSON.stringify(data) });
  }

  async getACGLines(birthData: any) {
    return this.request('/acg/map', { method: 'POST', body: JSON.stringify(birthData) });
  }

  async getFinancialReport(birthData: any) {
    return this.request('/financial/analysis', { method: 'POST', body: JSON.stringify(birthData) });
  }

  async getFirdaria(birthData: any) {
    return this.request('/timelords/firdaria', { method: 'POST', body: JSON.stringify(birthData) });
  }

  async getZodiacalReleasing(birthData: any) {
    return this.request('/timelords/zodiacal-releasing', { method: 'POST', body: JSON.stringify(birthData) });
  }

  async getPlanetaryHours(data: any) {
    return this.request('/planetary-hours/calculate', { method: 'POST', body: JSON.stringify(data) });
  }

  async getNameAnalysis(data: any) {
    return this.request('/name-analysis/reading', { method: 'POST', body: JSON.stringify(data) });
  }

  // Courses — read from Supabase (Learn CMS), falling back to FastAPI if the
  // tables are empty/unseeded or the query errors so nothing breaks.
  async getCourses() {
    try {
      const supabase = getLearnSupabase();
      if (supabase) {
        const { data, error } = await supabase
          .from('learn_courses')
          .select('*, learn_lessons(id, title, duration_minutes, sort_order)')
          .order('level_order', { ascending: true })
          .order('sort_order', { ascending: true });

        if (!error && data && data.length > 0) {
          return data.map((c: any) => {
            const lessons = (c.learn_lessons || [])
              .slice()
              .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
              .map((l: any) => ({ id: l.id, title: l.title, duration_minutes: l.duration_minutes }));
            return {
              id: c.id,
              title: c.title,
              description: c.description,
              level: c.level,
              level_order: c.level_order,
              level_label: c.level_label,
              is_free: c.is_free,
              image_emoji: c.image_emoji,
              image_url: c.image_url,
              prerequisite_id: c.prerequisite_id,
              coming_soon: !!c.coming_soon,
              lesson_count: lessons.length,
              lessons,
            };
          });
        }
      }
    } catch { /* fall through to FastAPI */ }
    return this.request('/courses/');
  }

  async getCourse(courseId: string) {
    try {
      const supabase = getLearnSupabase();
      if (supabase) {
        const { data, error } = await supabase
          .from('learn_courses')
          .select('*, learn_lessons(id, title, duration_minutes, sort_order)')
          .eq('id', courseId)
          .single();

        if (!error && data) {
          const c: any = data;
          const lessons = (c.learn_lessons || [])
            .slice()
            .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
            .map((l: any) => ({ id: l.id, title: l.title, duration_minutes: l.duration_minutes }));
          return {
            id: c.id,
            title: c.title,
            description: c.description,
            level: c.level,
            level_order: c.level_order,
            level_label: c.level_label,
            is_free: c.is_free,
            image_emoji: c.image_emoji,
            image_url: c.image_url,
            prerequisite_id: c.prerequisite_id,
            coming_soon: !!c.coming_soon,
            lesson_count: lessons.length,
            lessons,
          };
        }
      }
    } catch { /* fall through to FastAPI */ }
    return this.request(`/courses/${courseId}`);
  }

  async getLesson(courseId: string, lessonId: string) {
    try {
      const supabase = getLearnSupabase();
      if (supabase) {
        const { data, error } = await supabase
          .from('learn_lessons')
          .select('*, learn_courses(title)')
          .eq('id', lessonId)
          .eq('course_id', courseId)
          .single();

        if (!error && data) {
          const l: any = data;
          const courseTitle = Array.isArray(l.learn_courses)
            ? l.learn_courses[0]?.title
            : l.learn_courses?.title;
          return {
            id: l.id,
            title: l.title,
            duration_minutes: l.duration_minutes,
            content: l.content,
            course_id: l.course_id,
            course_title: courseTitle ?? null,
            objectives: l.objectives || [],
            key_terms: l.key_terms || [],
            chart_focus: l.chart_focus,
            quiz: l.quiz || [],
            image_url: l.image_url,
            slides: Array.isArray(l.slides) ? l.slides : [],
          };
        }
      }
    } catch { /* fall through to FastAPI */ }
    return this.request(`/courses/${courseId}/lessons/${lessonId}`);
  }

  async completeLesson(courseId: string, lessonId: string, userId: string) {
    return this.request(`/courses/${courseId}/lessons/${lessonId}/complete`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  }

  async getCourseProgress(userId: string) {
    return this.request(`/courses/progress?user_id=${encodeURIComponent(userId)}`);
  }

  async getCoursesMeta() {
    return this.request('/courses/meta');
  }

  // Subscription
  async getSubscriptionStatus() {
    return this.request('/subscription/status');
  }

  /** AI readings left this month, including referral bonuses. */
  async getAiAllowance() {
    return this.request('/ai/allowance');
  }

  // AI Streaming
  async streamAIInterpretation(
    data: any,
    onChunk: (text: string) => void,
    onDone: () => void
  ) {
    const url = '/api/ai/interpret';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      if (res.status === 429) throw readingLimitError();
      throw new Error(`AI stream error: ${res.status} ${errorText.substring(0, 200)}`);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.replace(/\r$/, '');
        if (trimmed.startsWith('data: ')) {
          const raw = trimmed.slice(6);
          if (raw === '[DONE]') {
            onDone();
            return;
          }
          // Backend sends JSON-encoded text tokens to preserve newlines
          try {
            const decoded = JSON.parse(raw);
            onChunk(decoded);
          } catch {
            // Fallback: treat as plain text (backward compat or error messages)
            onChunk(raw);
          }
        }
      }
    }
    onDone();
  }

  // Divine Timing (horary)
  async detectDivineHouse(question: string) {
    return this.request('/divine-timing/detect-house', { method: 'POST', body: JSON.stringify({ question }) });
  }

  async askDivineTiming(data: any) {
    return this.request('/divine-timing/ask', { method: 'POST', body: JSON.stringify(data) }, 45000);
  }

  // ── Station Alerts (retrograde / station / direct, personal) ──
  async stationsWatch(days = 120) {
    return this.request(`/stations/watch?days=${days}`);
  }

  async stationsAlerts(limit = 30) {
    return this.request(`/stations/alerts?limit=${limit}`);
  }

  async stationsAlert(id: string) {
    return this.request(`/stations/alerts/${encodeURIComponent(id)}`);
  }

  async stationsOutcome(predictionId: string, outcome: 'yes' | 'partly' | 'no') {
    return this.request(`/stations/predictions/${encodeURIComponent(predictionId)}/outcome`, {
      method: 'POST', body: JSON.stringify({ outcome }),
    });
  }

  async stationsScorecard() {
    return this.request('/stations/scorecard');
  }

  async stationsPrefs() {
    return this.request('/stations/prefs');
  }

  async stationsSavePrefs(prefs: { enabled?: boolean; bodies?: string[]; types?: string[]; push_mode?: 'tight' | 'all' | 'off' }) {
    return this.request('/stations/prefs', { method: 'PUT', body: JSON.stringify(prefs) });
  }

  async markDivineOutcome(questionId: string, outcome: string) {
    return this.request('/divine-timing/outcome', { method: 'POST', body: JSON.stringify({ question_id: questionId, outcome }) });
  }

  async streamDivineNarration(
    data: any,
    onChunk: (text: string) => void,
    onDone: () => void,
  ) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const res = await fetch(`${API_BASE}/divine-timing/narrate`, {
      method: 'POST', headers, body: JSON.stringify(data),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`${res.status} ${t.slice(0, 200)}`);
    }
    const reader = res.body?.getReader();
    if (!reader) throw new Error('No response body');
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.replace(/\r$/, '');
        if (trimmed.startsWith('data: ')) {
          const raw = trimmed.slice(6);
          if (raw === '[DONE]') { onDone(); return; }
          try { onChunk(JSON.parse(raw)); } catch { onChunk(raw); }
        }
      }
    }
    onDone();
  }

  // Pathway — 2nd + 10th house signature engine (rulers, layers, chains, midpoints)
  async getPathwayAnalysis(data: any) {
    return this.request('/pathway/analyze', { method: 'POST', body: JSON.stringify(data) });
  }

  async getPathway(data: any) {
    return this.request('/pathway/reading', { method: 'POST', body: JSON.stringify(data) });
  }

  // Fixed Stars
  async getFixedStars(birthData: any) {
    return this.request('/fixed-stars/reading', { method: 'POST', body: JSON.stringify(birthData) });
  }

  // Rectification
  async getRectification(data: any) {
    return this.request('/rectification/analyze-direct', { method: 'POST', body: JSON.stringify(data) }, 60000);
  }

  async analyzeRectification(data: any) {
    return this.request('/rectification/analyze-direct', { method: 'POST', body: JSON.stringify(data) }, 60000);
  }

  async adaptiveFilter(data: any) {
    return this.request('/rectification/adaptive-filter', { method: 'POST', body: JSON.stringify(data) });
  }

  /**
   * In-app guide agent (SSE). Answers product questions and can navigate.
   */
  async streamGuideAgent(
    body: {
      message: string;
      messages: { role: 'user' | 'assistant'; content: string }[];
      current_route?: string;
      language?: string;
      session_id?: string | null;
    },
    handlers: {
      onText: (delta: string) => void;
      onNavigate?: (nav: { route: string; reason: string }) => void;
      onSession?: (sessionId: string) => void;
      onError?: (message: string) => void;
    },
    signal?: AbortSignal,
  ): Promise<void> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const res = await fetch('/api/guide-agent', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      let detail = `Guide error ${res.status}`;
      try {
        const j = await res.json();
        if (j?.detail) detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
      } catch {}
      throw new Error(detail);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.replace(/\r$/, '');
        if (!trimmed.startsWith('data: ')) continue;
        const raw = trimmed.slice(6);
        if (raw === '[DONE]') return;

        let evt: any;
        try {
          evt = JSON.parse(raw);
        } catch {
          continue;
        }

        switch (evt?.type) {
          case 'text':
            handlers.onText(evt.value);
            break;
          case 'navigate':
            handlers.onNavigate?.(evt.value);
            break;
          case 'session':
            handlers.onSession?.(evt.value?.session_id);
            break;
          case 'error':
            handlers.onError?.(String(evt.value));
            break;
        }
      }
    }
  }

  /**
   * Conversational rectification agent (SSE).
   *
   * Streams one assistant turn. The caller owns the transcript and the `state`
   * envelope — pass both back on the next turn. Candidate lists stay on the
   * server, so `state` stays small.
   */
  async streamRectificationAgent(
    body: {
      message: string;
      messages: { role: 'user' | 'assistant'; content: string }[];
      state: any;
      session_id?: string | null;
      language?: string;
    },
    handlers: {
      onText: (delta: string) => void;
      onTool?: (tool: { name: string; status: 'running' | 'done'; summary?: string; total_remaining?: number | null }) => void;
      onResult?: (result: any) => void;
      onState?: (state: any) => void;
      onSession?: (sessionId: string) => void;
      onError?: (message: string) => void;
    },
    signal?: AbortSignal,
  ): Promise<void> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const res = await fetch('/api/rectification-agent', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      let detail = `Agent error ${res.status}`;
      try {
        const j = await res.json();
        if (j?.detail) detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
      } catch {}
      throw new Error(detail);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.replace(/\r$/, '');
        if (!trimmed.startsWith('data: ')) continue;
        const raw = trimmed.slice(6);
        if (raw === '[DONE]') return;

        let evt: any;
        try {
          evt = JSON.parse(raw);
        } catch {
          continue; // ignore malformed frames rather than killing the stream
        }

        switch (evt?.type) {
          case 'text':
            handlers.onText(evt.value);
            break;
          case 'tool':
            handlers.onTool?.(evt.value);
            break;
          case 'result':
            handlers.onResult?.(evt.value);
            break;
          case 'state':
            handlers.onState?.(evt.value);
            break;
          case 'session':
            handlers.onSession?.(evt.value?.session_id);
            break;
          case 'error':
            handlers.onError?.(String(evt.value));
            break;
        }
      }
    }
  }

  async generateSoulAvatar(appearance: string, archetype: string, sign: string, userId: string = ''): Promise<string> {
    const result = await this.request('/ai/generate-avatar', {
      method: 'POST',
      body: JSON.stringify({ appearance, archetype, sign, user_id: userId }),
    }, 60000);
    return result.image_url;
  }

  // Year Ahead / Galactic Forecast
  async getYearAhead(data: any) {
    return this.request('/transits/forecasts/events', { method: 'POST', body: JSON.stringify(data) }, 45000);
  }

  async getGalacticForecast(data: any) {
    return this.request('/transits/forecasts/events', { method: 'POST', body: JSON.stringify(data) }, 45000);
  }

  // Forecast events (used by moon phase forecast service)
  async getForecastEvents(windowDays = 30, startDate?: string) {
    return this.request('/transits/forecasts/events', {
      method: 'POST',
      body: JSON.stringify({ window_days: windowDays, start_date: startDate ?? null }),
    });
  }

  // Midpoints
  async getMidpoints(data: any) {
    return this.request('/synastry/midpoints', { method: 'POST', body: JSON.stringify(data) });
  }

  // Moon Phases
  async getMoonPhaseReading(data: any) {
    return this.request('/transits/moon-phase-reading', { method: 'POST', body: JSON.stringify(data) });
  }

  // Monthly Calendar
  async getMonthlyCalendar(data: any) {
    return this.request('/transits/calendars/month', { method: 'POST', body: JSON.stringify(data) });
  }

  // Upcoming eclipses
  async getUpcomingEclipses() {
    return this.request('/transits/eclipses/upcoming');
  }

  // World Echo
  async getWorldEchoToday() {
    return this.request('/world-echo/today');
  }

  async computeWorldEchoScan(date: string, scanType = 'global', scanLocation?: string) {
    return this.request('/world-echo/scan/compute', {
      method: 'POST',
      body: JSON.stringify({ date, scan_type: scanType, scan_location: scanLocation ?? null }),
    }, 60000);
  }

  async getWorldEchoEvent(eventId: string) {
    return this.request(`/world-echo/event/${eventId}`);
  }

  async getWorldEchoWhyMatched(eventId: string, scanDate?: string) {
    const qs = scanDate ? `?scan_date=${encodeURIComponent(scanDate)}` : '';
    return this.request(`/world-echo/event/${encodeURIComponent(eventId)}/why-matched${qs}`);
  }

  async getWorldEchoDate(date: string, scanType = 'global') {
    return this.request(`/world-echo/date/${encodeURIComponent(date)}?scan_type=${scanType}`);
  }

  async getWorldEchoPatterns(scanId: string, patternName: string) {
    return this.request(`/world-echo/pattern/${encodeURIComponent(scanId)}/${encodeURIComponent(patternName)}`);
  }

  // Layer B — where today's echo lands (per-country activation + houses).
  async getWorldEchoLocalize(date: string, topN = 12) {
    return this.request(`/world-echo/localize/${encodeURIComponent(date)}?top_n=${topN}`, {}, 30000);
  }

  // Layer C — recurring themes across today's top echoes.
  async getWorldEchoThemes(date: string, topK = 25) {
    return this.request(`/world-echo/themes/${encodeURIComponent(date)}?top_k=${topK}`, {}, 30000);
  }

  // Cosmic Videos
  async renderCosmicVideo(data: any) {
    return this.request('/videos/render', { method: 'POST', body: JSON.stringify(data) });
  }

  async getVideoRenderStatus(videoId: string) {
    return this.request(`/videos/status/${videoId}`);
  }

  async getMyCosmicVideos(limit = 20, offset = 0) {
    return this.request(`/videos/my-videos?limit=${limit}&offset=${offset}`);
  }

  async generateVideoScript(templateId: string, astroData: any) {
    return this.request('/videos/generate-script', {
      method: 'POST',
      body: JSON.stringify({ template_id: templateId, astro_data: astroData }),
    }, 60000);
  }

  // Profiles
  async getProfile(userId: string) {
    return this.request(`/profiles/${userId}`);
  }

  async updateProfile(userId: string, data: any) {
    return this.request(`/profiles/${userId}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  // Full-world city search (birth-place autocomplete) — backed by the
  // `cities` table (GeoNames-derived, pg_trgm indexed) in align-api-v2.
  // Short timeout: this is a live-typing UX, a slow response should fail
  // fast so the caller can fall back to the bundled local dataset rather
  // than hang the input.
  async searchCitiesRemote(query: string, limit = 10): Promise<CityData[]> {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    const res = await this.request(`/cities/search?${params.toString()}`, { method: 'GET' }, 8000);
    return (res.results || []).map((r: any) => ({
      name: r.name,
      country: r.country,
      region: r.region ?? undefined,
      lat: r.lat,
      lon: r.lon,
      population: r.population || undefined,
    }));
  }
}

export const api = new AlignAPI();

/**
 * Build the standard birth-data payload from a user profile.
 * Every backend endpoint that accepts birth data requires at minimum:
 *   name, date, time, latitude, longitude, timezone
 * Reads house_system from the astrology settings store so all chart
 * calculations respect the user's chosen house system.
 */
export function buildBirthData(profile: any, overrides?: { house_system?: string }) {
  // Read house system from store (works because zustand getState is sync)
  let houseSystem = overrides?.house_system || 'Whole Sign';
  try {
    const { useAstrologySettings } = require('@/stores/astrologySettingsStore');
    const stored = useAstrologySettings.getState().houseSystem;
    if (stored && !overrides?.house_system) {
      const map: Record<string, string> = {
        'placidus': 'Placidus',
        'whole_sign': 'Whole Sign',
        'koch': 'Koch',
        'campanus': 'Campanus',
        'regiomontanus': 'Regiomontanus',
        'equal': 'Equal',
        'porphyry': 'Porphyry',
        'alcabitius': 'Alcabitius',
      };
      houseSystem = map[stored] || 'Whole Sign';
    }
  } catch {}

  const { resolveTimezoneOffset } = require('@/lib/timezoneOffset');
  const { offset, label } = resolveTimezoneOffset(
    profile.timezone,
    profile.longitude,
    profile.birth_date,
    profile.birth_time,
    profile.latitude,
  );

  return {
    name: profile.display_name || '',
    date: profile.birth_date,
    time: profile.birth_time || '12:00',
    latitude: profile.latitude,
    longitude: profile.longitude,
    timezone: label,
    tz_offset: offset,
    location: profile.birth_location || '',
    house_system: houseSystem,
  };
}
