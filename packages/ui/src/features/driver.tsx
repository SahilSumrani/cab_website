'use client';
import { useEffect, useRef, useState } from 'react';
import { api, errorText } from '../api';
import { Shell, RideCard, useSession } from '../components';
import { Login } from './authentication';
import { RouteMap } from './maps';
import { DriverHistory, DriverSupport } from './driver-sections';
import { Radio, Route as RouteIcon } from 'lucide-react';
import type { Ride } from '../types';
interface DriverProfile {
  available: boolean;
  verified: boolean;
  vehicle_id: string | null;
}
export function DriverApp() {
  const session = useSession(),
    [profile, setProfile] = useState<DriverProfile | null>(null),
    [rides, setRides] = useState<Ride[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [sharing, setSharing] = useState(false),
    [locationStatus, setLocationStatus] = useState(
      'Location sharing is off. Keep this page open and visible during active duty.',
    ),
    [view, setView] = useState<'duty' | 'history' | 'support'>('duty'),
    [hasMore, setHasMore] = useState(false);
  const watch = useRef<number | null>(null),
    lastSent = useRef(0),
    inflight = useRef(false),
    sequence = useRef(0),
    sessionId = useRef(''),
    historyExhausted = useRef(false);
  const current = rides.find((ride) =>
    ['assigned', 'driver_accepted', 'arrived', 'in_progress'].includes(ride.status),
  );
  async function refresh() {
    try {
      const [p, r] = await Promise.all([
        api<DriverProfile>('/driver/profile'),
        api<Ride[]>('/driver/rides?limit=50&offset=0'),
      ]);
      setProfile(p);
      setRides((previous) => [
        ...r,
        ...previous.filter((ride) => !r.some((item) => item.id === ride.id)),
      ]);
      setHasMore(!historyExhausted.current && r.length === 50);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function loadMore() {
    setBusy(true);
    try {
      const next = await api<Ride[]>('/driver/rides?limit=50&offset=' + rides.length);
      setRides((previous) => [
        ...previous,
        ...next.filter((ride) => !previous.some((item) => item.id === ride.id)),
      ]);
      historyExhausted.current = next.length < 50;
      setHasMore(!historyExhausted.current);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (session.user?.role !== 'driver') return;
    void refresh();
    const interval = setInterval(() => void refresh(), 10000);
    return () => clearInterval(interval);
  }, [session.user?.id]);
  useEffect(() => {
    if (!sharing || !profile?.available) {
      setSharing(false);
      return;
    }
    let disposed = false;
    function stopWatch() {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    }
    function startWatch() {
      if (disposed || document.visibilityState === 'hidden') return;
      if (!navigator.geolocation) {
        setLocationStatus('Browser location is unavailable.');
        setSharing(false);
        return;
      }
      watch.current = navigator.geolocation.watchPosition(
        async (position) => {
          if (
            disposed ||
            inflight.current ||
            Date.now() - lastSent.current < 2500 ||
            document.visibilityState === 'hidden'
          )
            return;
          if (position.coords.accuracy > 100 || Date.now() - position.timestamp > 30000) {
            setLocationStatus('Waiting for a more accurate GPS reading.');
            return;
          }
          lastSent.current = Date.now();
          inflight.current = true;
          try {
            await api(current ? '/driver/rides/' + current.id + '/location' : '/driver/location', {
              lat: position.coords.latitude,
              lng: position.coords.longitude,
              accuracy: position.coords.accuracy,
              clientTs: Math.round(position.timestamp),
              seq: ++sequence.current,
              sessionId: sessionId.current,
              ...(Number.isFinite(position.coords.heading)
                ? { heading: position.coords.heading }
                : {}),
            });
            if (!disposed)
              setLocationStatus('Location sharing is active. Keep this page open and visible.');
          } catch (e) {
            if (!disposed) setLocationStatus(errorText(e));
          } finally {
            inflight.current = false;
          }
        },
        (failure) => {
          if (disposed) return;
          setLocationStatus(
            failure.code === 1
              ? 'Location permission denied. Enable it in browser settings.'
              : 'GPS is unavailable. Waiting for another reading.',
          );
          if (failure.code === 1) {
            stopWatch();
            setSharing(false);
          }
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
      );
    }
    const visibility = () => {
      stopWatch();
      if (document.visibilityState === 'hidden')
        setLocationStatus(
          'Tracking paused: this page is hidden. Background GPS is not guaranteed.',
        );
      else startWatch();
    };
    startWatch();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      disposed = true;
      stopWatch();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [sharing, profile?.available, current?.id]);
  async function action(name: string) {
    if (!current) return;
    setBusy(true);
    try {
      await api('/driver/rides/' + current.id + '/' + name, {});
      if (['complete', 'reject'].includes(name)) setSharing(false);
      await refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const navigationPoint = current?.status === 'in_progress' ? current.dropoff : current?.pickup;
  const navigationLabel =
    current?.status === 'in_progress' ? 'Navigate to destination' : 'Navigate to pickup';
  return (
    <Shell role="driver" user={session.user}>
      <main className="content driver-dashboard">
        {session.loading ? (
          <p>Loading account…</p>
        ) : !session.user ? (
          <Login portal="driver" onDone={() => void session.reload()} />
        ) : session.user.role !== 'driver' ? (
          <p>This account is not a verified Mileway driver account. Contact operations.</p>
        ) : (
          <>
            <div className="driver-dashboard-head">
              <div>
                <h1>Driver dashboard</h1>
                <p>Manage your shift, assignments and ride history.</p>
              </div>
              <span className={profile?.available ? 'duty-badge on' : 'duty-badge'}>
                {profile?.available ? 'On duty' : 'Off duty'}
              </span>
            </div>
            <nav className="driver-tabs" aria-label="Driver sections">
              {(
                [
                  ['duty', 'On duty'],
                  ['history', 'Ride history'],
                  ['support', 'Support'],
                ] as const
              ).map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  aria-current={view === key ? 'page' : undefined}
                  onClick={() => setView(key)}
                >
                  {label}
                </button>
              ))}
            </nav>
            <p className="error" role="alert">
              {error}
            </p>
            {view === 'duty' && (
              <>
                <section className="driver-shift" aria-labelledby="driver-shift-title">
                  <div>
                    <h2 id="driver-shift-title">Shift status</h2>
                    <p>
                      {profile?.verified
                        ? 'Your account is ready for assignments.'
                        : 'Operations must verify your driver account before you go on duty.'}
                    </p>
                  </div>
                  <label className="driver-switch">
                    <input
                      type="checkbox"
                      role="switch"
                      checked={profile?.available ?? false}
                      disabled={busy || !profile?.verified}
                      onChange={async (event) => {
                        const available = event.target.checked;
                        setBusy(true);
                        try {
                          await api('/driver/availability', { available }, 'PATCH');
                          if (!available) {
                            setSharing(false);
                            setLocationStatus('You are offline. Location sharing stopped.');
                          }
                          await refresh();
                        } catch (e) {
                          setError(errorText(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                    <span>{profile?.available ? 'Go off duty' : 'Go on duty'}</span>
                  </label>
                </section>
                <section className="driver-location" aria-label="Location sharing">
                  <div className="driver-location-title">
                    <Radio size={22} aria-hidden="true" />
                    <h2>Location sharing</h2>
                  </div>
                  <p>
                    Keep this page open and visible while on duty. Browser GPS pauses when the tab
                    is hidden and cannot be guaranteed after screen lock or browser close.
                  </p>
                  <button
                    type="button"
                    disabled={!profile?.available}
                    className="secondary"
                    onClick={() => {
                      if (!sharing) {
                        sessionId.current = crypto.randomUUID();
                        sequence.current = 0;
                        lastSent.current = 0;
                      }
                      setSharing(!sharing);
                    }}
                  >
                    {sharing ? 'Stop sharing location' : 'Share my location'}
                  </button>
                  <p role="status">{locationStatus}</p>
                </section>
                <section className="driver-assignment" aria-labelledby="driver-assignment-title">
                  <h2 id="driver-assignment-title">Current assignment</h2>
                  {current ? (
                    <div className="driver-assignment-layout">
                      <div className="driver-assignment-map">
                        <RouteMap
                          pickup={current.pickup}
                          dropoff={current.dropoff}
                          polyline={current.encoded_polyline}
                        />
                      </div>
                      <div className="driver-assignment-details">
                        <RideCard ride={current} />
                        <div className="driver-assignment-actions">
                          {current.status === 'assigned' && (
                            <>
                              <button
                                disabled={busy}
                                className="primary"
                                onClick={() => void action('accept')}
                              >
                                Accept assignment
                              </button>
                              <button
                                disabled={busy}
                                className="secondary"
                                onClick={() => void action('reject')}
                              >
                                Decline
                              </button>
                            </>
                          )}
                          {current.status === 'driver_accepted' && (
                            <button
                              disabled={busy}
                              className="primary"
                              onClick={() => void action('arrive')}
                            >
                              I’ve arrived
                            </button>
                          )}
                          {current.status === 'arrived' && (
                            <button
                              disabled={busy}
                              className="primary"
                              onClick={() => void action('start')}
                            >
                              Start ride
                            </button>
                          )}
                          {current.status === 'in_progress' && (
                            <button
                              disabled={busy}
                              className="primary"
                              onClick={() => void action('complete')}
                            >
                              Complete ride
                            </button>
                          )}
                          {navigationPoint && (
                            <a
                              className="secondary"
                              target="_blank"
                              rel="noreferrer"
                              href={
                                'https://www.google.com/maps/dir/?api=1&destination=' +
                                encodeURIComponent(navigationPoint.lat + ',' + navigationPoint.lng)
                              }
                            >
                              <RouteIcon size={20} />
                              {navigationLabel}
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="driver-empty">
                      <RouteIcon size={30} aria-hidden="true" />
                      <h3>No active assignment</h3>
                      <p>When operations assigns you a compatible ride, it will appear here.</p>
                    </div>
                  )}
                </section>
              </>
            )}
            {view === 'history' && (
              <DriverHistory
                rides={rides}
                busy={busy}
                hasMore={hasMore}
                onMore={() => void loadMore()}
              />
            )}
            {view === 'support' && <DriverSupport />}
            {error && (
              <button type="button" onClick={() => void refresh()}>
                Retry loading
              </button>
            )}
          </>
        )}
      </main>
    </Shell>
  );
}
