import { money, statusName } from '../api';

export interface OperationsReport {
  bookingsByStatus: { status: string; count: number }[];
  bookingsByCategory: { name: string; count: number }[];
  completedEstimatedFarePaise: string;
  revenueAvailable: false;
}

export interface OperationsHealth {
  database: string;
  cache: string;
  enabledServiceZones: number;
  enabledTariffs: number;
}

export interface OperationsNotifications {
  webPushEnabled: boolean;
  whatsappEnabled: boolean;
  smsEnabled: boolean;
  message: string;
}

export function ReportsSection({ report }: { report: OperationsReport }) {
  return (
    <section className="panel" aria-label="Booking report">
      <h3>Bookings by status</h3>
      <dl className="operations-list">
        {report.bookingsByStatus.map((item) => (
          <div key={item.status}>
            <dt>{statusName(item.status)}</dt>
            <dd>{item.count}</dd>
          </div>
        ))}
      </dl>
      {!report.bookingsByStatus.length && <p>No bookings recorded yet.</p>}
      <h3>Bookings by vehicle category</h3>
      <dl className="operations-list">
        {report.bookingsByCategory.map((item) => (
          <div key={item.name}>
            <dt>{item.name}</dt>
            <dd>{item.count}</dd>
          </div>
        ))}
      </dl>
      <p>
        Completed ride estimates: {money(Number(report.completedEstimatedFarePaise))}. This is not
        collected revenue.
      </p>
    </section>
  );
}

export function HealthSection({ health }: { health: OperationsHealth }) {
  return (
    <section className="panel" aria-label="Service health">
      <h3>Service health</h3>
      <dl className="operations-list">
        <div>
          <dt>Database</dt>
          <dd>{health.database}</dd>
        </div>
        <div>
          <dt>Redis cache</dt>
          <dd>{health.cache}</dd>
        </div>
        <div>
          <dt>Enabled service zones</dt>
          <dd>{health.enabledServiceZones}</dd>
        </div>
        <div>
          <dt>Enabled tariffs</dt>
          <dd>{health.enabledTariffs}</dd>
        </div>
      </dl>
      <p>
        These checks show dependency availability and configuration counts; they do not measure
        ride capacity.
      </p>
    </section>
  );
}

export function NotificationsSection({
  notifications,
}: {
  notifications: OperationsNotifications;
}) {
  return (
    <section className="panel" aria-label="Notification delivery">
      <h3>Notification delivery</h3>
      <p>{notifications.message}</p>
      <dl className="operations-list">
        <div>
          <dt>Browser push</dt>
          <dd>{notifications.webPushEnabled ? 'Enabled' : 'Unavailable'}</dd>
        </div>
        <div>
          <dt>WhatsApp ride alerts</dt>
          <dd>{notifications.whatsappEnabled ? 'Enabled' : 'Unavailable'}</dd>
        </div>
        <div>
          <dt>SMS ride alerts</dt>
          <dd>{notifications.smsEnabled ? 'Enabled' : 'Unavailable'}</dd>
        </div>
      </dl>
    </section>
  );
}
