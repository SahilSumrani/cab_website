'use client';

import { useEffect, useState } from 'react';
import { api, errorText, money, statusName } from '../api';
import { RideCard } from '../components';
import type { Ride, Ticket } from '../types';

const rideStates = ['all', 'completed', 'cancelled', 'rejected'] as const;

export function DriverHistory({
  rides,
  busy,
  hasMore,
  onMore,
}: {
  rides: Ride[];
  busy: boolean;
  hasMore: boolean;
  onMore: () => void;
}) {
  const [state, setState] = useState<(typeof rideStates)[number]>('all');
  const [day, setDay] = useState('');
  const filtered = rides.filter(
    (ride) =>
      (state === 'all' || ride.status === state) &&
      (!day ||
        (() => {
          const date = new Date(ride.created_at);
          return (
            `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` ===
            day
          );
        })()),
  );
  const completed = filtered.filter((ride) => ride.status === 'completed');
  const total = completed.reduce((sum, ride) => sum + ride.fare_paise, 0);

  return (
    <section className="driver-history" aria-labelledby="driver-history-title">
      <div className="driver-section-heading">
        <div>
          <h2 id="driver-history-title">Ride history</h2>
          <p>Review assignments recorded for your account.</p>
        </div>
      </div>
      <div className="driver-filters">
        <label>
          Status
          <select value={state} onChange={(event) => setState(event.target.value as typeof state)}>
            {rideStates.map((value) => (
              <option key={value} value={value}>
                {value === 'all' ? 'All statuses' : statusName(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
        </label>
      </div>
      <div className="driver-total">
        <strong>{completed.length}</strong>
        <span>completed rides shown</span>
        <strong>{money(total)}</strong>
        <span>sum of quoted fares shown, not driver earnings or a payout balance</span>
      </div>
      {filtered.length ? (
        filtered.map((ride) => <RideCard key={ride.id} ride={ride} />)
      ) : (
        <p>No rides match these filters in the loaded history.</p>
      )}
      {hasMore && (
        <button className="secondary" type="button" disabled={busy} onClick={onMore}>
          {busy ? 'Loading rides…' : 'Load more rides'}
        </button>
      )}
      <p className="disclosure">
        Redeem and bank payouts are unavailable until an earnings ledger and payout service are
        configured.
      </p>
    </section>
  );
}

export function DriverSupport() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function refresh() {
    try {
      setTickets(await api<Ticket[]>('/support'));
      setError('');
    } catch (cause) {
      setError(errorText(cause));
    }
  }
  useEffect(() => {
    void refresh();
  }, []);

  return (
    <section className="driver-support" aria-labelledby="driver-support-title">
      <h2 id="driver-support-title">Driver support</h2>
      <p>Tell operations about a ride or account issue. You can check the request status here.</p>
      <p className="error" role="alert">
        {error}
      </p>
      <p role="status">{notice}</p>
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          setNotice('');
          try {
            await api('/support', { subject: subject.trim(), message: message.trim() });
            setSubject('');
            setMessage('');
            setNotice('Support request sent.');
            await refresh();
          } catch (cause) {
            setError(errorText(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Subject
          <input
            required
            maxLength={120}
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </label>
        <label>
          Describe the issue
          <textarea
            required
            maxLength={2000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <button className="primary" disabled={busy}>
          {busy ? 'Sending…' : 'Send support request'}
        </button>
      </form>
      <h3>Your requests</h3>
      {tickets.length ? (
        tickets.map((ticket) => (
          <article className="record" key={ticket.id}>
            <strong>{ticket.subject}</strong>
            <p>{ticket.message}</p>
            <small>{ticket.status === 'open' ? 'Awaiting support review' : 'Resolved'}</small>
          </article>
        ))
      ) : (
        <p>No support requests yet.</p>
      )}
    </section>
  );
}
