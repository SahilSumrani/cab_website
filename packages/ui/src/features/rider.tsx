'use client';
import { Shell, useSession } from '../components';
import { RouteSearch } from './booking';
import { NotificationSettings } from './notifications';
export function RiderApp() {
  const session = useSession();
  return (
    <Shell user={session.user}>
      <main>
        <section className="hero-photo">
          <div className="hero-copy">
            <h1>Delhi NCR, on your schedule.</h1>
            <p>Choose where you are going. See the available fares before you request a ride.</p>
          </div>
        </section>
        <div className="search-wrap">
          <RouteSearch landing />
        </div>
        <section className="editorial">
          <div>
            <h2>Plan the trip before you leave.</h2>
            <p>
              Enter your pickup and destination to compare the ride categories available for your
              route.
            </p>
            <p>
              You can check an estimate as a guest. Sign in when you are ready to request a driver.
            </p>
          </div>
          <img
            src="/illustrations/booking.svg"
            alt="Pickup and destination route illustration"
            width={480}
            height={350}
          />
        </section>
        <section className="editorial">
          <img
            src="/illustrations/fare.svg"
            alt="Fare receipt illustration"
            width={480}
            height={350}
          />
          <div>
            <h2>Review the fare.</h2>
            <p>
              Distance, journey time and the selected vehicle shape your estimate. You can see the
              fare components before continuing.
            </p>
            <a className="primary" href="/booking/">
              Check a route
            </a>
          </div>
        </section>
        <section className="editorial">
          <div>
            <h2>Follow your booking.</h2>
            <p>
              Once a driver is assigned, your ride page shows the driver and vehicle details. Live
              location appears while the driver shares it.
            </p>
            <a className="secondary" href="/profile/">
              View my rides
            </a>
          </div>
          <img
            src="/illustrations/ride.svg"
            alt="Ride tracking illustration"
            width={480}
            height={350}
          />
        </section>
        <section className="content">
          <NotificationSettings />
        </section>
      </main>
    </Shell>
  );
}
