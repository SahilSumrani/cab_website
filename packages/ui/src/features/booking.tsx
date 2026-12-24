'use client';
import { useEffect, useState } from 'react';
import { api, errorText, money } from '../api';
import type { Place, Quote, QuoteResult, Ride, User } from '../types';
import { LocationChoice, PlaceInput } from './places';
import { Login } from './authentication';
import { RouteMap } from './maps';
import { Shell, useSession } from '../components';
import { createQuotePayload } from '../quote-payload.mjs';
import { MapPin, Navigation, Route as RouteIcon } from 'lucide-react';
const DRAFT = 'mileway:next-route:v1';
const vehicleImages: Record<string, string> = {
  auto: 'auto',
  hatchback: 'mini',
  mini: 'mini',
  bike: 'bike',
  sedan: 'prime',
  suv: 'suv',
};
function VehicleIllustration({ category }: { category: string }) {
  const image = vehicleImages[category.toLowerCase()];
  return image ? (
    <img src={`/vehicles/${image}.png`} width="76" height="56" alt="" aria-hidden="true" />
  ) : null;
}
function readRoute(): { pickup: Place; dropoff: Place } | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null') as {
      createdAt: number;
      pickup: Place;
      dropoff: Place;
    } | null;
    if (
      !d ||
      Date.now() - d.createdAt > 600000 ||
      Date.now() < d.createdAt ||
      ![d.pickup, d.dropoff].every(
        (p) =>
          p &&
          Number.isFinite(p.lat) &&
          Math.abs(p.lat) <= 90 &&
          Number.isFinite(p.lng) &&
          Math.abs(p.lng) <= 180 &&
          typeof p.address === 'string',
      )
    ) {
      sessionStorage.removeItem(DRAFT);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}
export function RouteSearch({ landing = false }: { landing?: boolean }) {
  const [pickup, setPickup] = useState<Place | null>(null),
    [dropoff, setDropoff] = useState<Place | null>(null),
    [error, setError] = useState('');
  return (
    <section className="route-search">
      <div className="route-search-heading">
        <RouteIcon size={26} aria-hidden="true" />
        <h2>Plan your ride</h2>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!pickup || !dropoff) {
            setError('Select both addresses from the suggestions.');
            return;
          }
          if (pickup.lat === dropoff.lat && pickup.lng === dropoff.lng) {
            setError('Pickup and destination must be different.');
            return;
          }
          try {
            sessionStorage.setItem(
              DRAFT,
              JSON.stringify({ createdAt: Date.now(), pickup, dropoff }),
            );
            window.location.href = '/booking/';
          } catch {
            setError('Tab storage is blocked. Allow session storage to continue to review.');
          }
        }}
      >
        <div className="route-fields">
          <PlaceInput label="Pickup" value={pickup} onChange={setPickup} />
          <PlaceInput label="Destination" value={dropoff} onChange={setDropoff} />
          <button className="primary">See ride options</button>
        </div>
        <LocationChoice onSelect={setPickup} />
        <p role="alert" className="error">
          {error}
        </p>
        <p className="disclosure">
          See available fares before signing in. Ride requests require operator confirmation.
        </p>
      </form>
      {!landing && <a href="/">Back to Mileway home</a>}
    </section>
  );
}
export function Booking() {
  const session = useSession(),
    [route, setRoute] = useState<{ pickup: Place; dropoff: Place } | null>(null),
    [loaded, setLoaded] = useState(false),
    [result, setResult] = useState<QuoteResult | null>(null),
    [selected, setSelected] = useState<Quote | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [step, setStep] = useState<'choose' | 'review' | 'login' | 'confirm' | 'done'>('choose'),
    [user, setUser] = useState<User | null>(null),
    [ride, setRide] = useState<Ride | null>(null),
    [clock, setClock] = useState(Date.now());
  useEffect(() => {
    setRoute(readRoute());
    setLoaded(true);
  }, []);
  useEffect(() => {
    setUser(session.user);
  }, [session.user]);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  async function quote(value = route) {
    if (!value) return;
    setBusy(true);
    setError('');
    setResult(null);
    setSelected(null);
    setStep('choose');
    try {
      const data = await api<QuoteResult>('/quotes', createQuotePayload(value));
      setResult(data);
      if (!data.options.length)
        setError('No priced vehicle options are available for this route.');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (route) void quote(route);
  }, [route]);
  const expired = selected ? new Date(selected.expiresAt).getTime() <= clock : false;
  if (!loaded)
    return (
      <main className="content">
        <p>Loading your route…</p>
      </main>
    );
  function editRoute() {
    sessionStorage.removeItem(DRAFT);
    setRoute(null);
    setResult(null);
    setSelected(null);
    setError('');
    setStep('choose');
  }
  return (
    <Shell user={user}>
      <main className="content">
        <h1>{step === 'done' ? 'Request received' : 'Your Mileway ride'}</h1>
        {!route ? (
          <RouteSearch />
        ) : (
          <div className="booking-layout">
            <section className="booking-route" aria-label="Route summary">
              <div className="booking-route-heading">
                <h2>Your route</h2>
                <button className="secondary" type="button" onClick={editRoute}>
                  Adjust pickup or destination
                </button>
              </div>
              {result && (
                <RouteMap
                  pickup={route.pickup}
                  dropoff={route.dropoff}
                  polyline={result.encodedPolyline}
                />
              )}
              <dl className="route-summary">
                <div>
                  <dt>
                    <MapPin size={20} aria-hidden="true" />
                    Pickup
                  </dt>
                  <dd>{route.pickup.address}</dd>
                </div>
                <div>
                  <dt>
                    <Navigation size={20} aria-hidden="true" />
                    Destination
                  </dt>
                  <dd>{route.dropoff.address}</dd>
                </div>
              </dl>
              {result && (
                <p className="route-estimate">
                  <strong>{(result.distanceM / 1000).toFixed(1)} km</strong>
                  <span>Estimated route distance</span>
                  <strong>{Math.ceil(result.durationS / 60)} min</strong>
                  <span>Estimated journey time, not driver arrival</span>
                </p>
              )}
            </section>
            <section className="panel fare-panel">
              <p role="alert" className="error">
                {error}
              </p>
              {busy && (
                <div aria-busy="true" aria-label="Loading fares">
                  {[1, 2, 3].map((i) => (
                    <div className="skeleton-row" key={i} />
                  ))}
                </div>
              )}
              {!busy && step === 'choose' && (
                <>
                  <h2>Choose your ride</h2>
                  <p className="ride-options-note">
                    Fares are estimates for your selected route. Driver availability is confirmed
                    after your request.
                  </p>
                  {result?.options.map((option) => (
                    <button
                      className="vehicle-option"
                      type="button"
                      key={option.quoteId}
                      onClick={() => {
                        setSelected(option);
                        setStep('review');
                      }}
                    >
                      <VehicleIllustration category={option.category} />
                      <span>
                        <strong>{option.name}</strong>
                        <small>{option.seats} seats. Subject to assignment.</small>
                      </span>
                      <strong>{money(option.farePaise)}</strong>
                    </button>
                  ))}
                  {result && !result.options.length && (
                    <p>No priced vehicle options are available for this route.</p>
                  )}
                  {!result && (
                    <button className="primary" type="button" onClick={() => void quote()}>
                      Retry fare search
                    </button>
                  )}
                </>
              )}
              {!busy && selected && ['review', 'confirm'].includes(step) && (
                <>
                  <h2>{step === 'confirm' ? 'Confirm your request' : selected.name}</h2>
                  <strong className="fare-total">{money(selected.farePaise)}</strong>
                  <dl className="fare-breakdown">
                    {Object.entries(selected.components ?? {}).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key.replace(/Paise$/, '').replace(/([A-Z])/g, ' $1')}</dt>
                        <dd>{money(value)}</dd>
                      </div>
                    ))}
                  </dl>
                  <p>{result?.disclaimer}</p>
                  <p>
                    Payment arrangements require operator confirmation. Online payment is not
                    configured.
                  </p>
                  <p role="status">
                    {expired
                      ? 'Your estimate expired. Refresh to continue.'
                      : `Estimate valid for ${Math.max(0, Math.ceil((new Date(selected.expiresAt).getTime() - clock) / 1000))} seconds.`}
                  </p>
                  <button
                    className="primary"
                    type="button"
                    disabled={session.loading}
                    onClick={async () => {
                      if (expired) {
                        await quote();
                        return;
                      }
                      if (step === 'review') {
                        setStep(user ? 'confirm' : 'login');
                        return;
                      }
                      setBusy(true);
                      try {
                        const data = await api<Ride>('/rides', { quoteId: selected.quoteId });
                        setRide(data);
                        sessionStorage.removeItem(DRAFT);
                        setStep('done');
                      } catch (e) {
                        setError(errorText(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {expired ? 'Refresh fare' : step === 'review' ? 'Continue' : 'Request ride'}
                  </button>
                  <button className="secondary" type="button" onClick={() => setStep('choose')}>
                    Change vehicle
                  </button>
                </>
              )}
              {!busy && step === 'login' && (
                <Login
                  customerBooking
                  onDone={(verified) => {
                    if (verified.role !== 'customer') {
                      setError('Use a customer account to request a ride.');
                      return;
                    }
                    setUser(verified);
                    if (selected && new Date(selected.expiresAt).getTime() <= Date.now()) {
                      setError('Your estimate expired during sign-in. Refresh before requesting.');
                      void quote();
                    } else setStep('confirm');
                  }}
                />
              )}
              {step === 'done' && ride && (
                <>
                  <h2>Awaiting operator confirmation</h2>
                  <p>Your request is saved. A driver has not been confirmed yet.</p>
                  <p>Reference: {ride.id}</p>
                  <p>Request window ends {new Date(ride.deadline).toLocaleTimeString('en-IN')}.</p>
                  <a className="primary" href={'/track/?ride=' + encodeURIComponent(ride.id)}>
                    View booking status
                  </a>
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </Shell>
  );
}
