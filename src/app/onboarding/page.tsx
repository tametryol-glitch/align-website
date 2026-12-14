'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { createClient } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useRouter } from 'next/navigation';
import { Sparkles, MapPin, Clock, User, ChevronRight, ChevronLeft, HelpCircle, FileText, Search, Heart, Share2, Copy, Check } from 'lucide-react';
import { CitySearch } from '@/components/ui/CitySearch';
import { BirthDateSelect, isValidBirthDate } from '@/components/ui/BirthDateSelect';
import { indexMyPlacements } from '@/lib/cosmicIndexService';
import { getPendingBirth, clearPendingBirth } from '@/lib/pendingBirth';
import { saveRelationshipProfile } from '@/lib/relationshipProfileService';
import { api, buildBirthData } from '@/lib/api';
import { useTranslation } from 'react-i18next';
import { BigThreeCard } from '@/components/share';
import { generateShareUrl, shareCard } from '@/lib/shareCardUtils';
import OnboardingOffer from '@/components/OnboardingOffer';
import { RectificationAgentChat } from '@/components/rectification/RectificationAgentChat';

const STEPS = ['Welcome', 'Name', 'Birth Date', 'Birth Time', 'Location', 'Identity', 'Complete', 'Reveal', 'Share', 'Unlock'];

const GENDER_OPTIONS = ['Man', 'Woman', 'Non-binary', 'Other', 'Prefer not to say'];
const INTERESTED_IN_OPTIONS = ['Men', 'Women', 'Everyone'];

// ── Personality Reveal Data ────────────────────────────────────────

const SIGN_ELEMENT: Record<string, string> = {
  Aries: 'Fire', Taurus: 'Earth', Gemini: 'Air', Cancer: 'Water',
  Leo: 'Fire', Virgo: 'Earth', Libra: 'Air', Scorpio: 'Water',
  Sagittarius: 'Fire', Capricorn: 'Earth', Aquarius: 'Air', Pisces: 'Water',
};

const SIGN_GLYPH: Record<string, string> = {
  Aries: '♈', Taurus: '♉', Gemini: '♊', Cancer: '♋',
  Leo: '♌', Virgo: '♍', Libra: '♎', Scorpio: '♏',
  Sagittarius: '♐', Capricorn: '♑', Aquarius: '♒', Pisces: '♓',
};

const ELEMENT_COLOR: Record<string, string> = {
  Fire: 'from-red-500/20 to-orange-500/20 border-red-500/30',
  Earth: 'from-green-600/20 to-emerald-500/20 border-green-500/30',
  Air: 'from-sky-500/20 to-cyan-500/20 border-sky-500/30',
  Water: 'from-blue-600/20 to-indigo-500/20 border-blue-500/30',
};

export default function OnboardingPage() {
  const { t } = useTranslation();
  const { user, setProfile, profile } = useAuthStore();
  const router = useRouter();
  // Starts at the name step: the welcome screen was a pure click-through.
  const [step, setStep] = useState(1);
  const nameSkipped = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Form data
  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [birthDate, setBirthDate] = useState(profile?.birth_date || '');
  const [birthTime, setBirthTime] = useState(profile?.birth_time || '');
  const [birthLocation, setBirthLocation] = useState(profile?.birth_location || '');
  const [latitude, setLatitude] = useState<number | null>(profile?.latitude || null);
  const [longitude, setLongitude] = useState<number | null>(profile?.longitude || null);
  const [timezone, setTimezone] = useState(profile?.timezone || '');

  // "Do you know your birth time?" — asked right after the birth date. `false`
  // skips the time step, collects the birth city, then hands over to the
  // birth-time guide instead of letting them finish (or quit) with no time.
  const [timeKnown, setTimeKnown] = useState<boolean | null>(null);
  const [askTime, setAskTime] = useState(false);
  const [guideActive, setGuideActive] = useState(false);

  // Identity step (optional)
  const [gender, setGender] = useState('');
  const [interestedIn, setInterestedIn] = useState<string[]>([]);

  const toggleInterestedIn = (val: string) => {
    setInterestedIn(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val]
    );
  };

  // Personality reveal state
  const [sunSign, setSunSign] = useState('');
  const [moonSign, setMoonSign] = useState('');
  const [risingSign, setRisingSign] = useState('');
  const [chartLoading, setChartLoading] = useState(false);
  const [revealVisible, setRevealVisible] = useState({ title: false, sun: false, moon: false, rising: false, element: false, cta: false });
  const [shareCopied, setShareCopied] = useState(false);

  // Sync form fields when profile loads asynchronously
  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name || '');
      // A date typed into the landing-page teaser carries over so it is not asked twice.
      let prefill = '';
      try {
        const saved = localStorage.getItem('align_prefill_birth_date') || '';
        if (isValidBirthDate(saved)) prefill = saved;
      } catch {}
      setBirthDate(profile.birth_date || prefill);
      setBirthTime(profile.birth_time || '');
      setBirthLocation(profile.birth_location || '');
      setLatitude(profile.latitude || null);
      setLongitude(profile.longitude || null);
      setTimezone(profile.timezone || '');
    }
  }, [profile]);

  // Details given on /auth/start, before the account existed: save them as soon
  // as the profile loads, then carry on at the birth-time question.
  const pendingSaved = useRef(false);
  useEffect(() => {
    if (!user || !profile || pendingSaved.current) return;
    const pending = getPendingBirth();
    if (!pending) return;
    pendingSaved.current = true;
    if (profile.birth_date) {
      clearPendingBirth();
      return;
    }
    (async () => {
      const { data, error } = await createClient()
        .from('profiles')
        .update(pending)
        .eq('id', user.id)
        .select()
        .single();
      if (error || !data) {
        // Leave the details filled in; the normal steps will save them.
        setBirthDate(pending.birth_date);
        setBirthLocation(pending.birth_location);
        setLatitude(pending.latitude);
        setLongitude(pending.longitude);
        setTimezone(pending.timezone);
        return;
      }
      clearPendingBirth();
      setProfile(data);
      indexMyPlacements().catch(() => {});
      nameSkipped.current = true;
      setStep(2);
      setAskTime(true);
    })();
  }, [user, profile, setProfile]);

  // Signup already collected a name, so do not ask for it a second time. Only
  // once: going Back from the birth date lets them edit it.
  useEffect(() => {
    if (step === 1 && !nameSkipped.current && displayName.trim()) {
      nameSkipped.current = true;
      setStep(2);
    }
  }, [step, displayName]);

  async function saveProfile(): Promise<boolean> {
    if (!user) {
      setSaveError('You are not signed in. Please refresh and try again.');
      return false;
    }
    setSaving(true);
    setSaveError('');
    try {
      const supabase = createClient();

      const updates: any = {
        display_name: displayName.trim() || undefined,
        birth_date: birthDate || undefined,
        birth_time: birthTime || undefined,
        birth_location: birthLocation || undefined,
        latitude: latitude ?? undefined,
        longitude: longitude ?? undefined,
        timezone: timezone || undefined,
        gender_identity: gender || undefined,
        interested_in_genders: interestedIn.length > 0 ? interestedIn : undefined,
      };

      Object.keys(updates).forEach(k => updates[k] === undefined && delete updates[k]);

      const { data, error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select()
        .single();

      if (error) {
        console.error('[Onboarding] Supabase update error:', error);
        setSaveError('Could not save your profile. Please try again.');
        return false;
      }

      if (data) setProfile(data);
      if (data?.birth_date && data?.latitude && data?.longitude) {
        indexMyPlacements().catch(() => {});
      }
      return true;
    } catch (err) {
      console.error('[Onboarding] saveProfile failed:', err);
      setSaveError('Network error — check your connection and try again.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleComplete() {
    // Save identity fields to relationship profile (fire-and-forget)
    if (user?.id && (gender || interestedIn.length > 0)) {
      saveRelationshipProfile(user.id, {
        gender_identity: gender || null,
        interested_in_genders: interestedIn.length > 0 ? interestedIn : null,
      }).catch(() => {});
    }

    const saved = await saveProfile();
    if (!saved) return;

    // Try to fetch natal chart for personality reveal
    if (birthDate && latitude != null && longitude != null && timezone) {
      setChartLoading(true);
      try {
        const chartData = await api.getNatalChart({
          birth_date: birthDate,
          birth_time: birthTime || '12:00',
          latitude,
          longitude,
          timezone,
          house_system: 'Whole Sign',
        });

        const planets = chartData?.planets || [];
        const sun = planets.find((p: any) => p.name === 'Sun');
        const moon = planets.find((p: any) => p.name === 'Moon');
        const asc = planets.find((p: any) => p.name === 'Ascendant');

        if (sun?.sign) setSunSign(sun.sign);
        if (moon?.sign) setMoonSign(moon.sign);
        // Without a birth time the chart is cast for noon, so its Ascendant
        // is invented. Only reveal a Rising sign they can actually trust.
        if (asc?.sign && birthTime) setRisingSign(asc.sign);

        setChartLoading(false);
        startReveal();
        return;
      } catch (err) {
        console.warn('[Onboarding] Chart fetch failed, falling back to Sun sign:', err);
        setChartLoading(false);
        // Never drop a new user on the paywall without showing them
        // something first: the Sun sign needs only the date.
        const fallbackSun = getSunSign(birthDate);
        if (fallbackSun) {
          setSunSign(fallbackSun);
          startReveal();
          return;
        }
      }
    }

    setStep(9);
  }

  function startReveal() {
    setStep(7);
    // Stagger the reveal animations
    setTimeout(() => setRevealVisible(v => ({ ...v, title: true })), 200);
    setTimeout(() => setRevealVisible(v => ({ ...v, sun: true })), 800);
    setTimeout(() => setRevealVisible(v => ({ ...v, moon: true })), 1600);
    setTimeout(() => setRevealVisible(v => ({ ...v, rising: true })), 2400);
    setTimeout(() => setRevealVisible(v => ({ ...v, element: true })), 3200);
    setTimeout(() => setRevealVisible(v => ({ ...v, cta: true })), 3800);
  }

  /** They don't know their time: go get the birth city, then the guide. */
  function chooseGuide() {
    setAskTime(false);
    setTimeKnown(false);
    setSaveError('');
    setStep(4);
  }

  async function startGuide() {
    const saved = await saveProfile();
    if (saved) setGuideActive(true);
  }

  function leaveGuide(time24?: string) {
    if (time24) setBirthTime(time24);
    setGuideActive(false);
    setStep(5);
  }

  function canAdvance(): boolean {
    switch (step) {
      case 2: return isValidBirthDate(birthDate);
      case 4: return latitude != null && longitude != null && !!timezone;
      default: return true;
    }
  }

  function next() {
    if (!canAdvance()) return;
    // Right after the birth date: ask whether they know their time.
    if (step === 2 && !birthTime && timeKnown === null) {
      setAskTime(true);
      return;
    }
    if (step === 2 && !birthTime && timeKnown === false) {
      setStep(4);
      return;
    }
    if (step === 4 && !birthTime && timeKnown === false) {
      startGuide();
      return;
    }
    if (step < STEPS.length - 1) setStep(step + 1);
  }
  function prev() {
    // They skipped the time step; go back to the date and ask again.
    if (step === 4 && timeKnown === false && !birthTime) {
      setTimeKnown(null);
      setStep(2);
      return;
    }
    if (step > 1) setStep(step - 1);
  }

  // Step 6 estimates the Sun sign from the date alone. Step 7 replaces it with
  // the real ephemeris sign, so prefer that one if the chart already came back.
  const previewSunSign = sunSign || getSunSign(birthDate);

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className={`w-full ${step === 9 ? 'max-w-4xl' : guideActive ? 'max-w-2xl' : step >= 7 ? 'max-w-lg' : 'max-w-md'}`}>
        {/* Progress dots (hide on reveal and share steps) */}
        {step < 7 && !guideActive && (
          <div className="flex justify-center gap-2 mb-8">
            {STEPS.slice(0, 7).map((_, i) => (
              <div
                key={i}
                className={`w-2.5 h-2.5 rounded-full transition-colors ${
                  i <= step ? 'bg-accent-primary' : 'bg-bg-tertiary'
                }`}
              />
            ))}
          </div>
        )}

        <div className="card text-center">
          {/* Birth-time guide — they told us they don't know their time */}
          {guideActive && (
            <div className="py-2 text-left">
              <h2 className="text-xl font-display font-bold text-text-primary mb-1 text-center">
                {t('timeGuide.guideTitle', { defaultValue: "Let's find your birth time" })}
              </h2>
              <p className="text-sm text-text-tertiary mb-4 text-center">
                {t('timeGuide.guideSubtitle', { defaultValue: 'Answer a few questions about your life — each answer rules out possible times.' })}
              </p>
              <RectificationAgentChat onSaved={(time24) => leaveGuide(time24)} onSkip={() => leaveGuide()} />
            </div>
          )}

          {/* Step 0: Welcome */}
          {!guideActive && step === 0 && (
            <div className="py-8">
              <Image src="/logo.png" alt="Align logo" width={64} height={64} className="w-16 h-16 rounded-2xl mx-auto mb-6" />
              <h1 className="text-2xl font-display font-bold text-text-primary mb-3">
                {t('auth.welcome')}
              </h1>
              <p className="text-sm text-text-tertiary mb-8">
                Let&apos;s set up your cosmic profile. Your birth data helps us calculate accurate charts and personalized readings.
              </p>
              <button onClick={next} className="btn-primary w-full flex items-center justify-center gap-2">
                Get Started <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Step 1: Name */}
          {!guideActive && step === 1 && (
            <div className="py-6">
              <User className="w-10 h-10 text-accent-primary mx-auto mb-4" />
              <h2 className="text-xl font-display font-bold text-text-primary mb-2">What&apos;s your name?</h2>
              <p className="text-sm text-text-tertiary mb-6">This is how others will see you</p>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your display name"
                className="input text-center mb-6"
                autoFocus
              />
              <div className="flex gap-3">
                <button onClick={prev} className="btn-secondary flex-1">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={next} className="btn-primary flex-1 flex items-center justify-center gap-2">
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Birth Date */}
          {!guideActive && step === 2 && (
            <div className="py-6">
              <div className="text-3xl mb-4">🎂</div>
              <h2 className="text-xl font-display font-bold text-text-primary mb-2">When were you born?</h2>
              <p className="text-sm text-text-tertiary mb-4">Your birth date determines your Sun sign and planetary positions</p>
              <div className="bg-bg-tertiary rounded-xl p-3 mb-4 text-left">
                <div className="flex items-start gap-2">
                  <FileText className="w-4 h-4 text-accent-primary mt-0.5 shrink-0" />
                  <p className="text-xs text-text-secondary">
                    <span className="font-semibold text-text-primary">Where to find it:</span> Your birth certificate, hospital records, or baby book. Use the exact date — even one day off changes your chart.
                  </p>
                </div>
              </div>
              <div className="mb-6">
                <BirthDateSelect value={birthDate} onChange={setBirthDate} />
              </div>
              <div className="flex gap-3">
                <button onClick={prev} className="btn-secondary flex-1">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={next} disabled={!canAdvance()} className="btn-primary flex-1 flex items-center justify-center gap-2 disabled:opacity-40">
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Birth Time */}
          {!guideActive && step === 3 && (
            <div className="py-6">
              <Clock className="w-10 h-10 text-accent-primary mx-auto mb-4" />
              <h2 className="text-xl font-display font-bold text-text-primary mb-2">What time were you born?</h2>
              <p className="text-sm text-text-tertiary mb-4">This is the most important piece — it determines your Rising sign, house placements, and planetary angles</p>
              <div className="bg-bg-tertiary rounded-xl p-3 mb-4 text-left space-y-2">
                <div className="flex items-start gap-2">
                  <FileText className="w-4 h-4 text-accent-primary mt-0.5 shrink-0" />
                  <p className="text-xs text-text-secondary">
                    <span className="font-semibold text-text-primary">Where to find it:</span> Check your birth certificate — many list the exact time. You can also ask a parent or request hospital records.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <HelpCircle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                  <p className="text-xs text-text-secondary">
                    <span className="font-semibold text-text-primary">Why it matters:</span> Even a 15-minute difference can change your Rising sign. Without it, house placements and angles won&apos;t be accurate.
                  </p>
                </div>
              </div>
              <input
                type="time"
                value={birthTime}
                onChange={(e) => setBirthTime(e.target.value)}
                className="input text-center mb-3"
              />
              <button
                type="button"
                onClick={chooseGuide}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 transition-colors mb-4"
              >
                <Search className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-xs font-medium text-amber-400">{t('timeGuide.dontKnowLink', { defaultValue: "Don't know your birth time? Our guide will help you find it" })}</span>
              </button>
              <div className="flex gap-3">
                <button onClick={prev} className="btn-secondary flex-1">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={next} className="btn-primary flex-1 flex items-center justify-center gap-2">
                  {birthTime ? 'Next' : 'Skip'} <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Location */}
          {!guideActive && step === 4 && (
            <div className="py-6">
              <MapPin className="w-10 h-10 text-accent-primary mx-auto mb-4" />
              <h2 className="text-xl font-display font-bold text-text-primary mb-2">Where were you born?</h2>
              <p className="text-sm text-text-tertiary mb-4">Your birth location sets the angles of your chart — the horizon and meridian at the moment you arrived</p>
              <div className="bg-bg-tertiary rounded-xl p-3 mb-4 text-left">
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-accent-primary mt-0.5 shrink-0" />
                  <p className="text-xs text-text-secondary">
                    <span className="font-semibold text-text-primary">Be specific:</span> Search for the city you were born in, not where you grew up. The closer to your actual birthplace, the more accurate your Rising sign and houses.
                  </p>
                </div>
              </div>
              {timeKnown === false && !birthTime && (
                <p className="text-xs text-accent-primary bg-accent-primary/10 rounded-lg px-3 py-2 mb-4">
                  {t('timeGuide.cityFirst', { defaultValue: 'One more thing, then our birth-time guide takes over — it needs your birth city to work out your time.' })}
                </p>
              )}
              <div className="mb-6">
                <CitySearch
                  value={birthLocation}
                  onChange={(location, lat, lon, tz) => {
                    setBirthLocation(location);
                    setLatitude(lat);
                    setLongitude(lon);
                    setTimezone(tz);
                  }}
                  placeholder="Search city, state, or country..."
                />
              </div>
              {latitude == null && birthLocation && (
                <p className="text-xs text-amber-400 mb-3">Please select a city from the dropdown results</p>
              )}
              {saveError && (
                <p className="text-sm text-red-400 bg-red-400/10 px-3 py-2 rounded-lg mb-3">{saveError}</p>
              )}
              <div className="flex gap-3">
                <button onClick={prev} className="btn-secondary flex-1">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={next} disabled={latitude == null || longitude == null || !timezone || saving} className="btn-primary flex-1 flex items-center justify-center gap-2 disabled:opacity-40">
                  {timeKnown === false && !birthTime
                    ? t('timeGuide.findMyTime', { defaultValue: 'Find my birth time' })
                    : 'Next'} <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 5: Identity (optional) */}
          {!guideActive && step === 5 && (
            <div className="py-6">
              <Heart className="w-10 h-10 text-accent-primary mx-auto mb-4" />
              <h2 className="text-xl font-display font-bold text-text-primary mb-2">
                {t('onboarding.identifyAs', { defaultValue: "I identify as..." })}
              </h2>
              <p className="text-sm text-text-tertiary mb-6">
                {t('onboarding.personalizeHint', { defaultValue: "Help us personalize your experience. This is optional and can be changed later in Settings." })}
              </p>

              {/* Gender identity */}
              <p className="text-xs text-text-secondary font-semibold mb-2 text-left uppercase tracking-wider">
                {t('onboarding.identifyAs', { defaultValue: "I identify as..." })}
              </p>
              <div className="flex flex-wrap gap-2 mb-6">
                {GENDER_OPTIONS.map(option => (
                  <button
                    key={option}
                    onClick={() => setGender(gender === option ? '' : option)}
                    className={`px-4 py-2.5 rounded-full text-sm font-medium transition-colors ${
                      gender === option
                        ? 'bg-accent-primary/20 border-accent-primary text-accent-primary'
                        : 'bg-bg-tertiary border-border-primary text-text-secondary hover:border-accent-primary/50'
                    } border`}
                  >
                    {gender === option && '✓ '}{option}
                  </button>
                ))}
              </div>

              {/* Interested in */}
              <p className="text-xs text-text-secondary font-semibold mb-2 text-left uppercase tracking-wider">
                {t('onboarding.interestedIn', { defaultValue: "I'm interested in..." })}
              </p>
              <div className="flex flex-wrap gap-2 mb-6">
                {INTERESTED_IN_OPTIONS.map(option => (
                  <button
                    key={option}
                    onClick={() => toggleInterestedIn(option)}
                    className={`px-4 py-2.5 rounded-full text-sm font-medium transition-colors ${
                      interestedIn.includes(option)
                        ? 'bg-accent-primary/20 border-accent-primary text-accent-primary'
                        : 'bg-bg-tertiary border-border-primary text-text-secondary hover:border-accent-primary/50'
                    } border`}
                  >
                    {interestedIn.includes(option) && '✓ '}{option}
                  </button>
                ))}
              </div>

              <div className="flex gap-3">
                <button onClick={prev} className="btn-secondary flex-1">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={next} className="btn-primary flex-1 flex items-center justify-center gap-2">
                  {gender || interestedIn.length > 0 ? 'Next' : t('onboarding.skip', { defaultValue: 'Skip for now' })} <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 6: Complete */}
          {!guideActive && step === 6 && (
            <div className="py-8">
              <div className="text-4xl mb-4">✨</div>
              <h2 className="text-xl font-display font-bold text-text-primary mb-2">You&apos;re all set!</h2>
              {previewSunSign && (
                <div className="bg-gradient-cosmic rounded-xl p-4 border border-accent-muted mb-4">
                  <p className="text-xs text-accent-tertiary uppercase tracking-wider mb-1">Your Sun Sign</p>
                  <p className="text-2xl font-display font-bold text-text-primary">
                    {getSignGlyph(previewSunSign)} {previewSunSign}
                  </p>
                  <p className="text-xs text-text-tertiary mt-1">Complete your chart to discover your Moon &amp; Rising</p>
                </div>
              )}
              <p className="text-sm text-text-tertiary mb-6">
                Your cosmic profile is ready. Explore your chart, get readings, and connect with other stargazers.
              </p>
              {saveError && (
                <p className="text-sm text-red-400 bg-red-400/10 px-3 py-2 rounded-lg mb-4">{saveError}</p>
              )}
              <button
                onClick={handleComplete}
                disabled={saving || chartLoading}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                {saving || chartLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    {chartLoading ? t('onboarding.revealLoading') : t('editProfile.saving')}
                  </>
                ) : t('onboarding.enterTheCosmos')}
              </button>
              <button onClick={prev} className="btn-ghost w-full mt-2 text-sm">
                Go back
              </button>
            </div>
          )}

          {/* Step 7: Personality Reveal */}
          {!guideActive && step === 7 && (
            <div className="py-6 text-center">
              {/* Title */}
              <div className={`transition-all duration-700 ease-out ${revealVisible.title ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}>
                <div className="text-5xl mb-3">✨</div>
                <h2 className="text-2xl font-display font-bold text-text-primary mb-1">
                  {displayName ? t('onboarding.thisIsYou', { name: displayName.split(' ')[0] }) : t('onboarding.thisIsYouNoName')}
                </h2>
                <p className="text-xs text-text-tertiary mb-6">
                  {t('onboarding.cosmicFingerprint')}
                </p>
              </div>

              {/* Sun Sign Card */}
              <div className={`transition-all duration-700 ease-out mb-3 ${revealVisible.sun ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}>
                <div className={`bg-gradient-to-r ${ELEMENT_COLOR[SIGN_ELEMENT[sunSign] || 'Fire']} rounded-2xl p-4 border text-left`}>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="text-3xl">{SIGN_GLYPH[sunSign] || '☉'}</span>
                    <div className="flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{t('onboarding.yourSun')}</p>
                      <p className="text-lg font-display font-bold text-text-primary">{sunSign}</p>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-text-secondary">☉ {t('onboarding.coreIdentity')}</span>
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">{t('onboarding.sunSoul.' + sunSign)}</p>
                </div>
              </div>

              {/* Moon Sign Card (absent when the chart could not be fetched) */}
              {moonSign && (
              <div className={`transition-all duration-700 ease-out mb-3 ${revealVisible.moon ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}>
                <div className={`bg-gradient-to-r ${ELEMENT_COLOR[SIGN_ELEMENT[moonSign] || 'Water']} rounded-2xl p-4 border text-left`}>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="text-3xl">{SIGN_GLYPH[moonSign] || '☽'}</span>
                    <div className="flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{t('onboarding.yourMoon')}</p>
                      <p className="text-lg font-display font-bold text-text-primary">{moonSign}</p>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-text-secondary">☽ {t('onboarding.innerWorld')}</span>
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">{t('onboarding.moonHeart.' + moonSign)}</p>
                </div>
              </div>
              )}

              {/* Rising Sign Card: only with a known birth time */}
              {!risingSign && (
                <div className={`transition-all duration-700 ease-out mb-3 ${revealVisible.rising ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}>
                  <div className="rounded-2xl p-4 border border-border-primary bg-bg-tertiary/50 text-left">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{t('onboarding.yourRising')}</p>
                    <p className="text-sm text-text-secondary mt-1">
                      Your Rising sign needs your exact birth time. You can find it any time from your chart.
                    </p>
                  </div>
                </div>
              )}
              {risingSign && (
              <div className={`transition-all duration-700 ease-out mb-3 ${revealVisible.rising ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}>
                <div className={`bg-gradient-to-r ${ELEMENT_COLOR[SIGN_ELEMENT[risingSign] || 'Air']} rounded-2xl p-4 border text-left`}>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="text-3xl">{SIGN_GLYPH[risingSign] || '↑'}</span>
                    <div className="flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{t('onboarding.yourRising')}</p>
                      <p className="text-lg font-display font-bold text-text-primary">{risingSign}</p>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-text-secondary">↑ {t('onboarding.firstImpression')}</span>
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">{t('onboarding.risingMask.' + risingSign)}</p>
                </div>
              </div>
              )}

              {/* Element Summary */}
              <div className={`transition-all duration-700 ease-out mb-4 ${revealVisible.element ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}>
                <div className="bg-gradient-cosmic rounded-xl p-3 border border-accent-muted">
                  <p className="text-sm font-display font-semibold text-text-primary">
                    {t('onboarding.dominantElement', { element: t('onboarding.elementBalance.' + (SIGN_ELEMENT[sunSign] || 'Fire') + '.name') })}
                  </p>
                  <p className="text-xs text-text-tertiary mt-1">
                    {t('onboarding.elementBalance.' + (SIGN_ELEMENT[sunSign] || 'Fire') + '.feel')}
                  </p>
                </div>
              </div>

              {/* CTA */}
              <div className={`transition-all duration-700 ease-out ${revealVisible.cta ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}>
                <button
                  onClick={() => setStep(8)}
                  className="btn-primary w-full mb-2"
                >
                  {t('onboarding.exploreChart')}
                </button>
                <p className="text-[10px] text-text-muted">
                  {t('onboarding.justBeginning')}
                </p>
              </div>
            </div>
          )}

          {/* Step 8: Share Your Chart Card */}
          {!guideActive && step === 8 && (
            <div className="py-6 text-center">
              <div className="text-4xl mb-3">&#x1F4AB;</div>
              <h2 className="text-2xl font-display font-bold text-text-primary mb-2">
                Share your cosmic blueprint
              </h2>
              <p className="text-sm text-text-tertiary mb-6">
                Show friends your unique chart card and invite them to discover theirs
              </p>

              <div className="mb-6">
                <BigThreeCard
                  displayName={displayName || 'Stargazer'}
                  sunSign={sunSign}
                  moonSign={moonSign || '—'}
                  risingSign={risingSign || '—'}
                  aspect="square"
                />
              </div>

              <div className="flex gap-3 mb-3">
                <button
                  onClick={async () => {
                    const url = generateShareUrl('big-three', {
                      sun: sunSign,
                      moon: moonSign,
                      rising: risingSign,
                      name: displayName,
                    });
                    const result = await shareCard(
                      'My Align Chart',
                      `${displayName || 'My'} cosmic profile: ${[
                        sunSign && `${sunSign} Sun`,
                        moonSign && `${moonSign} Moon`,
                        risingSign && `${risingSign} Rising`,
                      ].filter(Boolean).join(', ')}`,
                      url,
                    );
                    if (result.copied) {
                      setShareCopied(true);
                      setTimeout(() => setShareCopied(false), 2000);
                    }
                  }}
                  className="btn-primary flex-1 flex items-center justify-center gap-2"
                >
                  <Share2 className="w-4 h-4" />
                  Share
                </button>
                <button
                  onClick={async () => {
                    const url = generateShareUrl('big-three', {
                      sun: sunSign,
                      moon: moonSign,
                      rising: risingSign,
                      name: displayName,
                    });
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      await navigator.clipboard.writeText(url);
                      setShareCopied(true);
                      setTimeout(() => setShareCopied(false), 2000);
                    }
                  }}
                  className="btn-secondary flex items-center justify-center gap-2 px-4"
                >
                  {shareCopied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                  {shareCopied ? 'Copied!' : 'Copy Link'}
                </button>
              </div>

              <button
                onClick={() => setStep(9)}
                className="btn-primary w-full mb-2"
              >
                See what you unlock
              </button>
              <button
                onClick={() => router.push('/your-day')}
                className="btn-ghost w-full text-sm text-text-muted"
              >
                Skip
              </button>
            </div>
          )}

          {/* Step 9: Plan offer — the highest-intent moment in the funnel.
              Before this existed, referred users never saw a plan at all. */}
          {!guideActive && step === 9 && <OnboardingOffer firstName={displayName.split(' ')[0]} />}
        </div>

        {/* "Do you know your time of birth?" — shown right after the birth date */}
        {askTime && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
            <div className="card w-full max-w-sm text-center py-6">
              <Clock className="w-10 h-10 text-accent-primary mx-auto mb-3" />
              <h2 className="text-lg font-display font-bold text-text-primary mb-2">
                {t('timeGuide.askTitle', { defaultValue: 'Do you know your time of birth?' })}
              </h2>
              <p className="text-sm text-text-tertiary mb-5">
                {t('timeGuide.askBody', { defaultValue: "It sets your Rising sign and houses. If you don't know it, no problem — our birth-time guide will help you find it by asking about your life." })}
              </p>
              <button
                onClick={() => { setAskTime(false); setTimeKnown(true); setStep(3); }}
                className="btn-primary w-full mb-2"
              >
                {t('timeGuide.yesKnow', { defaultValue: 'Yes, I know it' })}
              </button>
              <button onClick={chooseGuide} className="btn-secondary w-full">
                {t('timeGuide.noKnow', { defaultValue: "No, I don't know it" })}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function getSunSign(dateStr: string): string {
  // Read the parts off the string. `new Date('1992-03-20')` is parsed as UTC
  // midnight, so getMonth()/getDate() in any negative-offset timezone hand back
  // the 19th — which flips every cusp birthday in the Americas to the sign
  // before. Splitting the string keeps the date the user actually picked.
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  if (!parts) return '';
  const m = Number(parts[2]) - 1;
  const day = Number(parts[3]);
  if (m < 0 || m > 11) return '';
  const signs = ['Capricorn','Aquarius','Pisces','Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius'];
  const cutoffs = [20,19,20,20,21,21,22,23,23,23,22,22];
  return day < cutoffs[m] ? signs[m] : signs[(m + 1) % 12];
}

function getSignGlyph(sign: string): string {
  const g: Record<string, string> = { Aries:'♈', Taurus:'♉', Gemini:'♊', Cancer:'♋', Leo:'♌', Virgo:'♍', Libra:'♎', Scorpio:'♏', Sagittarius:'♐', Capricorn:'♑', Aquarius:'♒', Pisces:'♓' };
  return g[sign] || '✦';
}
