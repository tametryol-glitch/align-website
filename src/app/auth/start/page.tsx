'use client';

/**
 * Birth details come before the account. Google sign-in creates the account the
 * moment it is clicked, so asking afterwards left accounts with no birth date.
 */
import { useEffect, useState, Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { BirthDateSelect, isValidBirthDate } from '@/components/ui/BirthDateSelect';
import { CitySearch } from '@/components/ui/CitySearch';
import { getPendingBirth, savePendingBirth } from '@/lib/pendingBirth';

export default function StartPage() {
  return (
    <Suspense>
      <StartPageInner />
    </Suspense>
  );
}

function StartPageInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [birthDate, setBirthDate] = useState('');
  const [birthLocation, setBirthLocation] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [timezone, setTimezone] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = getPendingBirth();
    if (saved) {
      setBirthDate(saved.birth_date);
      setBirthLocation(saved.birth_location);
      setLatitude(saved.latitude);
      setLongitude(saved.longitude);
      setTimezone(saved.timezone);
      return;
    }
    // A date typed into the landing-page teaser carries over.
    try {
      const teaser = localStorage.getItem('align_prefill_birth_date') || '';
      if (isValidBirthDate(teaser)) setBirthDate(teaser);
    } catch {}
  }, []);

  const ready = isValidBirthDate(birthDate) && latitude != null && longitude != null && !!timezone;

  function handleContinue() {
    if (!ready) return;
    const saved = savePendingBirth({
      birth_date: birthDate,
      birth_location: birthLocation,
      latitude: latitude!,
      longitude: longitude!,
      timezone,
    });
    if (!saved) {
      setError('Your browser is blocking storage. Allow it for this site, then try again.');
      return;
    }
    // Keep ?ref=, ?source= and ?plan= for the signup page.
    const query = searchParams.toString();
    router.push(query ? `/auth/signup?${query}` : '/auth/signup');
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Image src="/logo.png" alt="Align logo" width={64} height={64} className="w-16 h-16 rounded-2xl mx-auto mb-4" />
          <h1 className="text-3xl font-display font-bold text-text-primary">{t('onboarding.title')}</h1>
          <p className="text-text-tertiary mt-2">{t('onboarding.subtitle')}</p>
        </div>

        <div className="card space-y-5">
          <div>
            <p className="text-sm font-medium text-text-secondary mb-1.5">{t('onboarding.birthDate')}</p>
            <BirthDateSelect value={birthDate} onChange={setBirthDate} />
          </div>
          <div>
            <p className="text-sm font-medium text-text-secondary mb-1.5">{t('onboarding.birthPlace')}</p>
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
          {error && <p className="text-sm text-red-400 bg-red-400/10 px-3 py-2 rounded-lg">{error}</p>}
          <button onClick={handleContinue} disabled={!ready} className="btn-primary w-full disabled:opacity-40">
            {t('onboarding.continue')}
          </button>
          <p className="text-center text-sm text-text-muted">
            {t('auth.hasAccount')}{' '}
            <Link href="/auth/login" className="text-accent-primary hover:text-accent-secondary">
              {t('auth.login')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
