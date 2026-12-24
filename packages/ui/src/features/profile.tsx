'use client';
import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import { Shell, useSession, RideCard } from '../components';
import { Login } from './authentication';
import { PlaceInput } from './places';
import type { Ride, Ticket, Place } from '../types';
interface Address extends Place {
  id: string;
  label: string;
}
export function Profile() {
  const session = useSession(),
    [view, setView] = useState('rides'),
    [rides, setRides] = useState<Ride[]>([]),
    [tickets, setTickets] = useState<Ticket[]>([]),
    [addresses, setAddresses] = useState<Address[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [subject, setSubject] = useState(''),
    [message, setMessage] = useState(''),
    [label, setLabel] = useState(''),
    [place, setPlace] = useState<Place | null>(null);
  useEffect(() => {
    setView(new URLSearchParams(window.location.search).get('view') || 'rides');
  }, []);
  async function load() {
    if (!session.user) return;
    setBusy(true);
    setError('');
    try {
      if (view === 'rides') setRides(await api<Ride[]>('/rides'));
      else if (view === 'support') setTickets(await api<Ticket[]>('/support'));
      else if (view === 'addresses') setAddresses(await api<Address[]>('/me/addresses'));
      else {
        setName(session.user.name);
        setEmail(session.user.email ?? '');
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, [view, session.user?.id]);
  const perform = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell user={session.user}>
      <main className="content">
        <nav className="tabs" aria-label="Account sections">
          {[
            ['rides', 'My rides'],
            ['account', 'Account'],
            ['addresses', 'Saved places'],
            ['support', 'Support'],
          ].map(([key, title]) => (
            <a
              key={key}
              aria-current={view === key ? 'page' : undefined}
              href={'/profile/?view=' + key}
            >
              {title}
            </a>
          ))}
        </nav>
        {session.loading ? (
          <p>Loading your account…</p>
        ) : !session.user ? (
          <>
            <p role="alert">{session.error}</p>
            <Login onDone={() => void session.reload()} />
          </>
        ) : session.user.role !== 'customer' ? (
          <p>Use a customer account for this area.</p>
        ) : (
          <>
            <h1>
              {(
                {
                  rides: 'Your rides',
                  account: 'Account',
                  addresses: 'Saved places',
                  support: 'Support',
                } as Record<string, string>
              )[view] ?? 'Account'}
            </h1>
            <p role="status">{busy ? 'Loading…' : error}</p>
            {view === 'rides' && (
              <section className="ride-list">
                {!busy && !rides.length && (
                  <p>
                    No rides yet. <a href="/booking/">Find your next ride</a>.
                  </p>
                )}
                {rides.map((ride) => (
                  <RideCard key={ride.id} ride={ride}>
                    <div className="row">
                      <a className="secondary" href={'/track/?ride=' + ride.id}>
                        Ride details
                      </a>
                      {['pending', 'accepted', 'assigned', 'driver_accepted', 'arrived'].includes(
                        ride.status,
                      ) && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm('Cancel this ride request?'))
                              void perform(() =>
                                api('/rides/' + ride.id + '/cancel', {
                                  reason: 'Customer requested cancellation',
                                }),
                              );
                          }}
                        >
                          Cancel ride
                        </button>
                      )}
                    </div>
                  </RideCard>
                ))}
              </section>
            )}
            {view === 'account' && (
              <form
                className="panel form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void perform(() =>
                    api('/me', { name: name.trim(), email: email.trim() || null }, 'PATCH'),
                  );
                }}
              >
                <label>
                  Name
                  <input
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  Email
                  <input
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <p>Verified phone: {session.user.phone}</p>
                <button className="primary" disabled={busy}>
                  Save details
                </button>
              </form>
            )}
            {view === 'addresses' && (
              <>
                <form
                  className="panel form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!place) {
                      setError('Select an address from the suggestions.');
                      return;
                    }
                    void perform(async () => {
                      await api('/me/addresses', {
                        label: label.trim(),
                        address: place.address,
                        lat: place.lat,
                        lng: place.lng,
                      });
                      setLabel('');
                      setPlace(null);
                    });
                  }}
                >
                  <label>
                    Label
                    <input
                      required
                      maxLength={50}
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="Home or work"
                    />
                  </label>
                  <PlaceInput label="Saved address" value={place} onChange={setPlace} />
                  <button className="primary" disabled={busy}>
                    Save place
                  </button>
                </form>
                {addresses.map((address) => (
                  <article className="list-row" key={address.id}>
                    <div>
                      <h2>{address.label}</h2>
                      <p>{address.address}</p>
                    </div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void perform(() => api('/me/addresses/' + address.id, undefined, 'DELETE'))
                      }
                    >
                      Remove
                    </button>
                  </article>
                ))}
                {!busy && !addresses.length && <p>No saved places yet.</p>}
              </>
            )}
            {view === 'support' && (
              <>
                <form
                  className="panel form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void perform(async () => {
                      await api('/support', { subject: subject.trim(), message: message.trim() });
                      setSubject('');
                      setMessage('');
                    });
                  }}
                >
                  <label>
                    Subject
                    <input
                      required
                      maxLength={120}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    />
                  </label>
                  <label>
                    Tell us what happened
                    <textarea
                      required
                      maxLength={2000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    Send support request
                  </button>
                </form>
                {tickets.map((ticket) => (
                  <article className="list-row" key={ticket.id}>
                    <div>
                      <h2>{ticket.subject}</h2>
                      <p>{ticket.message}</p>
                      <strong>
                        {ticket.status === 'open' ? 'Awaiting support review' : 'Resolved'}
                      </strong>
                    </div>
                  </article>
                ))}
                {!busy && !tickets.length && <p>No support requests yet.</p>}
              </>
            )}
            {error && <button onClick={() => void load()}>Retry</button>}
          </>
        )}
      </main>
    </Shell>
  );
}
