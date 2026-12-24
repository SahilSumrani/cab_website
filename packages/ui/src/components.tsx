'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { Car, MapPin, Menu, LogOut, History, LifeBuoy, UserRound } from 'lucide-react';
import { api, ApiError, errorText, money, statusName } from './api';
import type { User, Ride } from './types';
export function useSession() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const reload = async () => {
    setLoading(true);
    try {
      const data = await api<{ user: User }>('/me');
      setUser(data.user);
      setError('');
    } catch (e) {
      setUser(null);
      if (!(e instanceof ApiError && e.status === 401)) setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void reload();
  }, []);
  return { user, loading, error, reload };
}
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="notice">
      {children}
    </p>
  );
}
export function Shell({
  role = 'rider',
  children,
  user,
}: {
  role?: 'rider' | 'driver' | 'admin';
  children: ReactNode;
  user?: User | null;
}) {
  const [menu, setMenu] = useState(false);
  return (
    <>
      <header className="site-header">
        <a className="brand" href="/">
          <span className="brand-mark">m.</span>mileway.
        </a>
        <nav aria-label="Main navigation" className={menu ? 'nav open' : 'nav'}>
          {role === 'rider' ? (
            <>
              <a href="/booking/">Book a ride</a>
              <a href="/profile/">My rides</a>
              <a href="/profile/?view=account">Account</a>
              <a href="/profile/?view=support">Support</a>
            </>
          ) : (
            <span>{role === 'driver' ? 'Driver dashboard' : 'Operations dashboard'}</span>
          )}
        </nav>
        <div className="nav-actions">
          {user ? (
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await api('/auth/logout', {});
                  window.location.reload();
                } catch (e) {
                  window.alert(errorText(e));
                }
              }}
            >
              <LogOut size={20} />
              Log out
            </button>
          ) : (
            <a className="secondary" href={role === 'rider' ? '/profile/' : '/'}>
              Sign in
            </a>
          )}
          {role === 'rider' && (
            <button
              className="menu"
              aria-label="Toggle navigation"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Menu />
            </button>
          )}
        </div>
      </header>
      {children}
      {role === 'rider' && (
        <nav className="mobile-bottom-nav" aria-label="Quick navigation">
          <a href="/">
            <Car size={22} aria-hidden="true" />
            Ride
          </a>
          <a href="/profile/">
            <History size={22} aria-hidden="true" />
            My rides
          </a>
          <a href="/profile/?view=support">
            <LifeBuoy size={22} aria-hidden="true" />
            Support
          </a>
          <a href="/profile/?view=account">
            <UserRound size={22} aria-hidden="true" />
            Account
          </a>
        </nav>
      )}
      <footer className="site-footer">
        <a className="brand" href="/">
          mileway.
        </a>
        <span>
          {role === 'rider'
            ? 'Delhi NCR ride requests'
            : role === 'driver'
              ? 'Driver portal'
              : 'Operations portal'}
        </span>
        {role === 'rider' && <a href="/profile/?view=support">Contact support</a>}
      </footer>
    </>
  );
}
export function RideCard({ ride, children }: { ride: Ride; children?: ReactNode }) {
  return (
    <article className="ride-card">
      <div className="row">
        <strong>{statusName(ride.status)}</strong>
        <strong>{money(ride.final_fare_paise ?? ride.fare_paise)}</strong>
      </div>
      <p>
        <MapPin size={20} />
        {ride.pickup.address}
      </p>
      <p>
        <MapPin size={20} />
        {ride.dropoff.address}
      </p>
      <p>
        <Car size={20} />
        {ride.category}
        {ride.driver_name ? ' — ' + ride.driver_name : ''}
        {ride.registration ? ' — ' + ride.registration : ''}
      </p>
      <small>
        {new Date(ride.created_at).toLocaleString('en-IN')} · Estimated fare unless finalized
      </small>
      {children}
    </article>
  );
}
