'use client';
import { useEffect, useState } from 'react';
import { api, errorText, money } from '../api';
import type { Place, Quote, QuoteResult, Ride, User } from '../types';
import { LocationChoice, PlaceInput } from './places';
import { Login } from './authentication';
import { Shell, useSession } from '../components';
import { createQuotePayload } from '../quote-payload.mjs';
import { MapPin, Navigation } from 'lucide-react';
const DRAFT = 'mileway:next-route:v1';
const vehicleShapes = {
  hatchback: {
    body: 'M8 35v-4q0-2 4-3l13-2 9-10q2-3 6-3h17q4 0 7 4l7 9 14 2q5 1 6 5v6h-9a8 8 0 0 0-16 0H33a8 8 0 0 0-16 0H8z',
    windows: 'M29 25l8-9q1-1 4-1h11v10zm26-10h2q3 0 5 3l5 7H55z',
  },
  sedan: {
    body: 'M7 35v-4q0-2 5-3l19-2 8-8q3-3 7-3h12q4 0 7 3l8 9 13 1q5 1 6 5v6h-9a8 8 0 0 0-16 0H33a8 8 0 0 0-16 0H7z',
    windows: 'M35 25l7-8q1-1 4-1h10v9zm24-9h1q3 0 5 3l5 6H59z',
  },
  suv: {
    body: 'M7 35v-5q0-2 5-3l14-2 4-12q1-3 5-3h23q4 0 6 4l5 11 15 2q5 1 6 5v7h-9a8 8 0 0 0-16 0H33a8 8 0 0 0-16 0H7z',
    windows: 'M29 23l3-10q0-1 2-1h11v11zm20-11h9q2 0 3 2l4 9H49z',
  },
} as const;
function VehicleIllustration({ category }: { category: string }) {
  const type = category === 'sedan' || category === 'suv' ? category : 'hatchback';
  const shape = vehicleShapes[type];
  return <svg viewBox="0 0 96 52" width="76" height="56" style={{ flex: 'none', width: 'clamp(58px, 6vw, 76px)', height: 'auto' }} aria-hidden="true" focusable="false">
    <ellipse cx="49" cy="43" rx="39" ry="3" fill="#dce6df" />
    <path d={shape.body} fill="#146c55" />
    <path d={shape.windows} fill="#d9f0e2" />
    <path d="M7 34h5m75-1h3" fill="none" stroke="#f4d781" strokeWidth="2" strokeLinecap="round" />
    {[25, 73].map(x => <g key={x}><circle cx={x} cy="38" r="7" fill="#142a27" /><circle cx={x} cy="38" r="3" fill="#b7edce" /></g>)}
  </svg>;
}
function readRoute(): { pickup: Place; dropoff: Place } | null { try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null') as { createdAt: number; pickup: Place; dropoff: Place } | null; if (!d || Date.now() - d.createdAt > 600000 || Date.now() < d.createdAt || ![d.pickup, d.dropoff].every(p => p && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180 && typeof p.address === 'string')) { sessionStorage.removeItem(DRAFT); return null; } return d; } catch { return null; } }
export function RouteSearch({ landing = false }: { landing?: boolean }) {
  const [pickup, setPickup] = useState<Place | null>(null), [dropoff, setDropoff] = useState<Place | null>(null), [error, setError] = useState('');
  return <section className="route-search"><h2>Where to?</h2><form onSubmit={event => { event.preventDefault(); if (!pickup || !dropoff) { setError('Select both addresses from the suggestions.'); return; } if (pickup.lat === dropoff.lat && pickup.lng === dropoff.lng) { setError('Pickup and destination must be different.'); return; } try { sessionStorage.setItem(DRAFT, JSON.stringify({ createdAt: Date.now(), pickup, dropoff })); window.location.href = '/booking/'; } catch { setError('Tab storage is blocked. Allow session storage to continue to review.'); } }}><div className="route-fields"><PlaceInput label="Pickup" value={pickup} onChange={setPickup} /><PlaceInput label="Destination" value={dropoff} onChange={setDropoff} /><button className="primary">Find my ride</button></div><LocationChoice onSelect={setPickup} /><p role="alert" className="error">{error}</p><p className="disclosure">View an estimate before signing in. Booking requests require operator confirmation.</p></form>{!landing && <a href="/">Back to Mileway home</a>}</section>;
}
export function Booking() {
  const session = useSession(), [route, setRoute] = useState<{ pickup: Place; dropoff: Place } | null>(null), [loaded, setLoaded] = useState(false), [result, setResult] = useState<QuoteResult | null>(null), [selected, setSelected] = useState<Quote | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [step, setStep] = useState<'choose' | 'review' | 'login' | 'confirm' | 'done'>('choose'), [user, setUser] = useState<User | null>(null), [ride, setRide] = useState<Ride | null>(null), [clock, setClock] = useState(Date.now());
  useEffect(() => { setRoute(readRoute()); setLoaded(true); }, []); useEffect(() => { setUser(session.user); }, [session.user]); useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(timer); }, []);
  async function quote(value = route) { if (!value) return; setBusy(true); setError(''); setResult(null); setSelected(null); setStep('choose'); try { const data = await api<QuoteResult>('/quotes', createQuotePayload(value)); setResult(data); if (!data.options.length) setError('No priced vehicle options are available for this route.'); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } }
  useEffect(() => { if (route) void quote(route); }, [route]);
  const expired = selected ? new Date(selected.expiresAt).getTime() <= clock : false;
  if (!loaded) return <main className="content"><p>Loading your route…</p></main>;
  function editRoute() { sessionStorage.removeItem(DRAFT); setRoute(null); setResult(null); setSelected(null); setError(''); setStep('choose'); }
  return <Shell user={user}><main className="content"><h1>{step === 'done' ? 'Request received' : 'Your Mileway ride'}</h1>{!route ? <RouteSearch /> : <div className="booking-layout">
    <section className="booking-route" aria-label="Route summary">
      <div className="booking-route-heading"><h2>Your route</h2><button className="secondary" type="button" onClick={editRoute}>Edit route</button></div>
      <dl className="route-summary">
        <div><dt><MapPin size={20} aria-hidden="true" />Pickup</dt><dd>{route.pickup.address}</dd></div>
        <div><dt><Navigation size={20} aria-hidden="true" />Destination</dt><dd>{route.dropoff.address}</dd></div>
      </dl>
      {result && <p className="route-estimate"><strong>{(result.distanceM / 1000).toFixed(1)} km</strong><span>Estimated route distance</span><strong>{Math.ceil(result.durationS / 60)} min</strong><span>Estimated journey time, not driver arrival</span></p>}
    </section>
    <section className="panel fare-panel">
      <p role="alert" className="error">{error}</p>
      {busy && <div aria-busy="true" aria-label="Loading fares">{[1, 2, 3].map(i => <div className="skeleton-row" key={i} />)}</div>}
      {!busy && step === 'choose' && <><h2>Choose your ride</h2>{result?.options.map(option => <button className="vehicle-option" type="button" key={option.quoteId} onClick={() => { setSelected(option); setStep('review'); }}><VehicleIllustration category={option.category} /><span><strong>{option.name}</strong><small>{option.seats} seats. Subject to assignment.</small></span><strong>{money(option.farePaise)}</strong></button>)}{result && !result.options.length && <p>No priced vehicle options are available for this route.</p>}{!result && <button className="primary" type="button" onClick={() => void quote()}>Retry fare search</button>}</>}
      {!busy && selected && ['review', 'confirm'].includes(step) && <><h2>{step === 'confirm' ? 'Confirm your request' : selected.name}</h2><strong className="fare-total">{money(selected.farePaise)}</strong><dl className="fare-breakdown">{Object.entries(selected.components ?? {}).map(([key, value]) => <div key={key}><dt>{key.replace(/Paise$/, '').replace(/([A-Z])/g, ' $1')}</dt><dd>{money(value)}</dd></div>)}</dl><p>{result?.disclaimer}</p><p>Payment arrangements require operator confirmation. Online payment is not configured.</p><p role="status">{expired ? 'Your estimate expired. Refresh to continue.' : `Estimate valid for ${Math.max(0, Math.ceil((new Date(selected.expiresAt).getTime() - clock) / 1000))} seconds.`}</p><button className="primary" type="button" disabled={session.loading} onClick={async () => { if (expired) { await quote(); return; } if (step === 'review') { setStep(user ? 'confirm' : 'login'); return; } setBusy(true); try { const data = await api<Ride>('/rides', { quoteId: selected.quoteId }); setRide(data); sessionStorage.removeItem(DRAFT); setStep('done'); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } }}>{expired ? 'Refresh fare' : step === 'review' ? 'Continue' : 'Request ride'}</button><button className="secondary" type="button" onClick={() => setStep('choose')}>Change vehicle</button></>}
      {!busy && step === 'login' && <Login customerBooking onDone={verified => { if (verified.role !== 'customer') { setError('Use a customer account to request a ride.'); return; } setUser(verified); if (selected && new Date(selected.expiresAt).getTime() <= Date.now()) { setError('Your estimate expired during sign-in. Refresh before requesting.'); void quote(); } else setStep('confirm'); }} />}
      {step === 'done' && ride && <><h2>Awaiting operator confirmation</h2><p>Your request is saved. A driver has not been confirmed yet.</p><p>Reference: {ride.id}</p><p>Request window ends {new Date(ride.deadline).toLocaleTimeString('en-IN')}.</p><a className="primary" href={'/track/?ride=' + encodeURIComponent(ride.id)}>View booking status</a></>}
    </section>
  </div>}</main></Shell>;
}
