'use client';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, errorText, statusName } from '../api';
import { RideCard, Shell, useSession } from '../components';
import { Login } from './authentication';
import { RouteMap } from './maps';
import { Star } from 'lucide-react';
import type { Ride, Tracking } from '../types';
export function TrackingPage() {
  const session = useSession(),
    [id, setId] = useState(''),
    [ride, setRide] = useState<Ride | null>(null),
    [tracking, setTracking] = useState<Tracking | null>(null),
    [events, setEvents] = useState<{ action: string; created_at: string }[]>([]),
    [error, setError] = useState(''),
    [connection, setConnection] = useState('Connecting…'),
    [clock, setClock] = useState(Date.now()),
    [stars, setStars] = useState(5),
    [feedback, setFeedback] = useState(''),
    [rated, setRated] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    setId(new URLSearchParams(window.location.search).get('ride') || '');
  }, []);
  useEffect(() => {
    if (!id || !session.user) return;
    let disposed = false;
    async function refresh() {
      try {
        const [r, t, e] = await Promise.all([
          api<Ride>('/rides/' + id),
          api<Tracking>('/rides/' + id + '/location'),
          api<{ action: string; created_at: string }[]>('/rides/' + id + '/events'),
        ]);
        if (disposed) return;
        setRide(r);
        setTracking(t);
        setEvents(e);
        setError('');
      } catch (e) {
        if (!disposed) setError(errorText(e));
      }
    }
    void refresh();
    const poll = setInterval(() => void refresh(), 10000),
      tick = setInterval(() => setClock(Date.now()), 1000);
    const socket = io(process.env.NEXT_PUBLIC_REALTIME_URL || window.location.origin, {
      withCredentials: true,
      transports: ['websocket'],
      reconnectionAttempts: 6,
    });
    socket.on('connect', () =>
      socket.emit('watch_ride', { rideId: id }, (result: Tracking & { ok: boolean }) => {
        if (result.ok) {
          setTracking(result);
          setConnection('Live updates connected');
        } else setConnection('Live updates unavailable; status refresh remains available.');
      }),
    );
    socket.on('ride_update', (update: Tracking) => {
      setTracking(update);
      setRide((previous) => (previous ? { ...previous, status: update.status } : previous));
    });
    socket.on('disconnect', () =>
      setConnection('Disconnected. Reconnecting; status refresh remains available.'),
    );
    socket.on('connect_error', () =>
      setConnection('Live connection unavailable. Refreshing status periodically.'),
    );
    return () => {
      disposed = true;
      clearInterval(poll);
      clearInterval(tick);
      socket.disconnect();
    };
  }, [id, session.user?.id]);
  const fresh =
    tracking?.location && clock - Date.parse(tracking.location.recordedAt) < 30000
      ? tracking.location
      : null;
  return (
    <Shell user={session.user}>
      <main className="content">
        <h1>Ride updates</h1>
        {session.loading ? (
          <p>Loading account…</p>
        ) : !session.user ? (
          <Login onDone={() => void session.reload()} />
        ) : !id ? (
          <p>
            No ride reference was provided. <a href="/profile/">Open your rides</a>.
          </p>
        ) : (
          <>
            <p role="alert" className="error">
              {error}
            </p>
            {ride ? (
              <>
                <h2>{statusName(tracking?.status ?? ride.status)}</h2>
                <RideCard ride={ride} />
                <p role="status">{connection}</p>
                <p>
                  {fresh
                    ? 'Driver location updated ' +
                      new Date(fresh.recordedAt).toLocaleTimeString('en-IN')
                    : 'No recent driver location. The driver must keep the page open and location sharing active.'}
                </p>
                {['pending', 'accepted'].includes(ride.status) && (
                  <p>
                    {Math.max(0, Math.ceil((Date.parse(ride.deadline) - clock) / 1000))} seconds
                    left in the operator request window.
                  </p>
                )}
                <RouteMap
                  pickup={ride.pickup}
                  dropoff={ride.dropoff}
                  polyline={ride.encoded_polyline}
                  driver={fresh}
                />
                <h2>Ride history</h2>
                <ol className="timeline">
                  {events.map((event, index) => (
                    <li key={index}>
                      {statusName(event.action)}{' '}
                      <small>{new Date(event.created_at).toLocaleString('en-IN')}</small>
                    </li>
                  ))}
                </ol>
                {ride.status === 'completed' &&
                  session.user.role === 'customer' &&
                  (rated ? (
                    <p>Thank you for your feedback.</p>
                  ) : (
                    <form
                      className="panel form rating-form"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        setBusy(true);
                        try {
                          await api('/rides/' + id + '/rating', { stars, feedback });
                          setRated(true);
                        } catch (e) {
                          setError(errorText(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <h2>How was your ride?</h2>
                      <div className="rating-stars" role="group" aria-label="Rating out of five">
                        {[1, 2, 3, 4, 5].map((value) => (
                          <button
                            type="button"
                            key={value}
                            className={value <= stars ? 'rating-star selected' : 'rating-star'}
                            aria-label={`${value} star${value === 1 ? '' : 's'}`}
                            aria-pressed={stars === value}
                            onClick={() => setStars(value)}
                          >
                            <Star
                              size={34}
                              fill={value <= stars ? 'currentColor' : 'none'}
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                      <p className="rating-summary" aria-live="polite">
                        {stars} out of 5 stars selected
                      </p>
                      <label>
                        Feedback (optional)
                        <textarea
                          maxLength={500}
                          value={feedback}
                          onChange={(e) => setFeedback(e.target.value)}
                          placeholder="Tell us more about your trip"
                        />
                      </label>
                      <button disabled={busy} className="primary">
                        Submit rating
                      </button>
                      <p>
                        Need help with this ride?{' '}
                        <a href="/profile/?view=support">Contact support</a>.
                      </p>
                    </form>
                  ))}
              </>
            ) : (
              !error && <p>Loading ride…</p>
            )}
          </>
        )}
      </main>
    </Shell>
  );
}
