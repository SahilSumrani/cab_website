'use client';
import { useEffect, useState } from 'react';
import { api, errorText, money, statusName } from '../api';
import { Shell, useSession, RideCard } from '../components';
import { Login } from './authentication';
import type { Ride, Driver, Vehicle, Category } from '../types';
import { HealthSection, NotificationsSection, ReportsSection } from './operations-sections';
import type {
  OperationsHealth,
  OperationsNotifications,
  OperationsReport,
} from './operations-sections';
const views = [
  'overview',
  'bookings',
  'drivers',
  'vehicles',
  'pricing',
  'customers',
  'support',
  'notifications',
  'reports',
  'health',
  'audit',
] as const;
type View = (typeof views)[number];
interface Analytics {
  counts: { status: string; count: number }[];
  completedEstimatedFarePaise: string;
}
export function AdminApp() {
  const session = useSession(),
    [view, setView] = useState<View>('overview'),
    [rides, setRides] = useState<Ride[]>([]),
    [drivers, setDrivers] = useState<Driver[]>([]),
    [vehicles, setVehicles] = useState<Vehicle[]>([]),
    [categories, setCategories] = useState<Category[]>([]),
    [analytics, setAnalytics] = useState<Analytics | null>(null),
    [rows, setRows] = useState<Record<string, unknown>[]>([]),
    [report, setReport] = useState<OperationsReport | null>(null),
    [health, setHealth] = useState<OperationsHealth | null>(null),
    [notifications, setNotifications] = useState<OperationsNotifications | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [offset, setOffset] = useState(0);
  async function load() {
    setBusy(true);
    setError('');
    try {
      if (['overview', 'bookings', 'drivers', 'vehicles', 'pricing'].includes(view)) {
        const [r, d, v, c, a] = await Promise.all([
          api<Ride[]>('/admin/rides?limit=30&offset=' + offset),
          api<Driver[]>('/admin/drivers?limit=100'),
          api<Vehicle[]>('/admin/vehicles?limit=100'),
          api<Category[]>('/admin/categories'),
          api<Analytics>('/admin/analytics'),
        ]);
        setRides(r);
        setDrivers(d);
        setVehicles(v);
        setCategories(c);
        setAnalytics(a);
      } else if (view === 'reports') {
        setReport(await api<OperationsReport>('/admin/reports'));
      } else if (view === 'health') {
        setHealth(await api<OperationsHealth>('/admin/health'));
      } else if (view === 'notifications') {
        setNotifications(await api<OperationsNotifications>('/admin/notifications'));
      } else {
        const path =
          view === 'customers'
            ? '/admin/customers'
            : view === 'support'
              ? '/admin/support'
              : '/admin/audit';
        const data = await api<Record<string, unknown>[]>(path + '?limit=30&offset=' + offset);
        setRows(data);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (session.user?.role === 'admin') void load();
  }, [session.user?.id, view, offset]);
  async function mutate(path: string, body: unknown, method = 'POST') {
    setBusy(true);
    setError('');
    try {
      await api(path, body, method);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell role="admin" user={session.user}>
      <main className="content admin-content">
        <h1>Mileway operations</h1>
        {session.loading ? (
          <p>Loading account…</p>
        ) : !session.user ? (
          <Login portal="admin" onDone={() => void session.reload()} />
        ) : session.user.role !== 'admin' ? (
          <p>This account does not have operations access.</p>
        ) : (
          <>
            <nav className="tabs" aria-label="Operations sections">
              {views.map((item) => (
                <button
                  key={item}
                  aria-current={view === item ? 'page' : undefined}
                  onClick={() => {
                    setOffset(0);
                    setView(item);
                  }}
                >
                  {item}
                </button>
              ))}
            </nav>
            <div className="row">
              <h2>{view}</h2>
              <button disabled={busy} onClick={() => void load()}>
                Refresh
              </button>
            </div>
            <p role="status" className="error">
              {busy ? 'Loading…' : error}
            </p>
            {view === 'overview' && analytics && (
              <>
                <div className="metrics">
                  {analytics.counts.map((item) => (
                    <div key={item.status}>
                      <span>{statusName(item.status)}</span>
                      <strong>{item.count}</strong>
                    </div>
                  ))}
                </div>
                <p>
                  Completed estimated fares: {money(Number(analytics.completedEstimatedFarePaise))}
                  . This is not collected revenue.
                </p>
              </>
            )}
            {['overview', 'bookings'].includes(view) && (
              <>
                {rides.map((ride) => (
                  <RideCard ride={ride} key={ride.id}>
                    <div className="actions">
                      {ride.status === 'pending' && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => void mutate('/admin/rides/' + ride.id + '/accept', {})}
                          >
                            Accept
                          </button>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void mutate('/admin/rides/' + ride.id + '/reject', {
                                reason: 'Operator declined request',
                              })
                            }
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {ride.status === 'accepted' && (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            const values = new FormData(event.currentTarget);
                            void mutate('/admin/rides/' + ride.id + '/assign', {
                              driverId: String(values.get('driverId')),
                            });
                          }}
                        >
                          <label>
                            Compatible driver
                            <select name="driverId" required defaultValue="">
                              <option value="" disabled>
                                Choose a driver
                              </option>
                              {drivers
                                .filter(
                                  (driver) =>
                                    driver.available &&
                                    driver.verified &&
                                    vehicles.some(
                                      (vehicle) =>
                                        vehicle.id === driver.vehicle_id &&
                                        vehicle.active &&
                                        categories.some(
                                          (category) =>
                                            category.id === vehicle.category_id &&
                                            category.name === ride.category,
                                        ),
                                    ),
                                )
                                .map((driver) => (
                                  <option key={driver.user_id} value={driver.user_id}>
                                    {driver.name} — {driver.registration}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <button disabled={busy}>Assign driver</button>
                        </form>
                      )}
                      {['pending', 'accepted', 'assigned', 'driver_accepted', 'arrived'].includes(
                        ride.status,
                      ) && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm('Cancel this request?'))
                              void mutate('/admin/rides/' + ride.id + '/cancel', {
                                reason: 'Operator requested cancellation',
                              });
                          }}
                        >
                          Cancel ride
                        </button>
                      )}
                    </div>
                  </RideCard>
                ))}
                {!busy && !rides.length && <p>No bookings in this page.</p>}
                <Pagination offset={offset} setOffset={setOffset} hasMore={rides.length === 30} />
              </>
            )}
            {view === 'pricing' && (
              <div className="pricing-grid">
                {categories.map((category) => (
                  <TariffForm
                    category={category}
                    key={category.id}
                    busy={busy}
                    save={(body) => mutate('/admin/tariffs/' + category.id, body, 'PUT')}
                  />
                ))}
              </div>
            )}
            {view === 'vehicles' && (
              <>
                <form
                  className="panel form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const f = new FormData(event.currentTarget);
                    void mutate('/admin/vehicles', {
                      categoryId: f.get('categoryId'),
                      registration: f.get('registration'),
                      model: f.get('model'),
                    });
                  }}
                >
                  <h3>Add vehicle</h3>
                  <label>
                    Category
                    <select name="categoryId" required>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Registration
                    <input name="registration" required maxLength={20} />
                  </label>
                  <label>
                    Model
                    <input name="model" required maxLength={80} />
                  </label>
                  <button disabled={busy} className="primary">
                    Add vehicle
                  </button>
                </form>
                {vehicles.map((vehicle) => (
                  <article className="list-row" key={vehicle.id}>
                    <span>
                      {vehicle.registration} — {vehicle.model}
                    </span>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void mutate(
                          '/admin/vehicles/' + vehicle.id,
                          { active: !vehicle.active },
                          'PATCH',
                        )
                      }
                    >
                      {vehicle.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </article>
                ))}
              </>
            )}
            {view === 'drivers' && (
              <>
                <form
                  className="panel form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const f = new FormData(event.currentTarget);
                    void mutate('/admin/drivers', {
                      phone: f.get('phone'),
                      name: f.get('name'),
                      vehicleId: f.get('vehicleId'),
                      verified: f.get('verified') === 'on',
                    });
                  }}
                >
                  <h3>Add verified driver</h3>
                  <label>
                    Name
                    <input name="name" required maxLength={100} />
                  </label>
                  <label>
                    Mobile number (10 digits)
                    <input
                      name="phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      pattern="[6-9][0-9]{9}"
                      required
                      onInput={(event) => {
                        event.currentTarget.value = event.currentTarget.value
                          .replace(/\D/g, '')
                          .slice(0, 10);
                      }}
                    />
                  </label>
                  <label>
                    Vehicle
                    <select name="vehicleId" required>
                      {vehicles
                        .filter((v) => v.active)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.registration}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="checkbox">
                    <input name="verified" type="checkbox" />
                    Driver verified by operations
                  </label>
                  <button disabled={busy} className="primary">
                    Create driver
                  </button>
                </form>
                {drivers.map((driver) => (
                  <form
                    className="list-row"
                    key={driver.user_id}
                    onSubmit={(event) => {
                      event.preventDefault();
                      const f = new FormData(event.currentTarget);
                      void mutate(
                        '/admin/drivers/' + driver.user_id,
                        { vehicleId: f.get('vehicleId'), verified: f.get('verified') === 'on' },
                        'PATCH',
                      );
                    }}
                  >
                    <div>
                      <h3>{driver.name}</h3>
                      <p>
                        {driver.phone} — {driver.available ? 'Available' : 'Offline'}
                      </p>
                      <label>
                        Vehicle
                        <select name="vehicleId" defaultValue={driver.vehicle_id ?? ''} required>
                          {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.registration}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="checkbox">
                        <input type="checkbox" name="verified" defaultChecked={driver.verified} />
                        Verified
                      </label>
                    </div>
                    <button disabled={busy}>Save changes</button>
                  </form>
                ))}
              </>
            )}
            {view === 'reports' && report && <ReportsSection report={report} />}
            {view === 'health' && health && <HealthSection health={health} />}
            {view === 'notifications' && notifications && (
              <NotificationsSection notifications={notifications} />
            )}
            {['customers', 'support', 'audit'].includes(view) && (
              <>
                {!busy && !rows.length && <p>No records in this page.</p>}
                {rows.map((record, index) => (
                  <article className="record" key={String(record.id ?? index)}>
                    <dl>
                      {Object.entries(record).map(([key, value]) => (
                        <div key={key}>
                          <dt>{key.replaceAll('_', ' ')}</dt>
                          <dd>
                            {typeof value === 'object'
                              ? JSON.stringify(value)
                              : String(value ?? '—')}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {view === 'support' && record.status === 'open' && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          void mutate('/admin/support/' + String(record.id) + '/resolve', {})
                        }
                      >
                        Resolve ticket
                      </button>
                    )}
                  </article>
                ))}
                <Pagination offset={offset} setOffset={setOffset} hasMore={rows.length === 30} />
              </>
            )}
            {error && (
              <button disabled={busy} onClick={() => void load()}>
                Retry
              </button>
            )}
          </>
        )}
      </main>
    </Shell>
  );
}
function Pagination({
  offset,
  setOffset,
  hasMore,
}: {
  offset: number;
  setOffset: (value: number) => void;
  hasMore: boolean;
}) {
  return (
    <nav className="actions" aria-label="Pagination">
      <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>
        Previous
      </button>
      <span>Page {Math.floor(offset / 30) + 1}</span>
      <button disabled={!hasMore} onClick={() => setOffset(offset + 30)}>
        Next
      </button>
    </nav>
  );
}
function TariffForm({
  category,
  busy,
  save,
}: {
  category: Category;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
}) {
  return (
    <form
      className="panel form"
      onSubmit={(event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const amount = (key: string) => Math.round(Number(f.get(key)) * 100);
        void save({
          basePaise: amount('base'),
          perKmPaise: amount('km'),
          perMinutePaise: amount('minute'),
          minimumPaise: amount('minimum'),
          bookingFeePaise: amount('fee'),
          enabled: f.get('enabled') === 'on',
        });
      }}
    >
      <h3>{category.name}</h3>
      {[
        ['base', 'Base fare', category.base_paise],
        ['km', 'Per kilometre', category.per_km_paise],
        ['minute', 'Per minute', category.per_minute_paise],
        ['minimum', 'Minimum fare', category.minimum_paise],
        ['fee', 'Booking fee', category.booking_fee_paise],
      ].map(([name, label, value]) => (
        <label key={String(name)}>
          {label}
          <input
            name={String(name)}
            type="number"
            min={0}
            step="0.01"
            required
            defaultValue={Number(value ?? 0) / 100}
          />
        </label>
      ))}
      <label className="checkbox">
        <input type="checkbox" name="enabled" defaultChecked={category.tariff_enabled} />
        Approved and available for booking
      </label>
      <p>No competitor rates are prefilled. Approve operational rates before enabling.</p>
      <button className="primary" disabled={busy}>
        Save tariff
      </button>
    </form>
  );
}
