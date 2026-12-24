export function registerOperationsRoutes(api, { admin, sent, q, redis }) {
  api.get('/notifications/config', (_, res) => sent(res, {
    enabled: false,
    reason: 'Web push delivery is not configured for this service.',
  }));

  api.get('/admin/notifications', admin, (_, res) => sent(res, {
    webPushEnabled: false,
    whatsappEnabled: false,
    smsEnabled: false,
    message: 'Notification delivery and delivery logs are not configured.',
  }));

  api.get('/admin/reports', admin, async (_, res) => {
    const [statuses, categories, total] = await Promise.all([
      q('SELECT status, count(*)::int AS count FROM rides GROUP BY status ORDER BY status'),
      q('SELECT c.name, count(r.id)::int AS count FROM categories c LEFT JOIN quotes q ON q.category_id=c.id LEFT JOIN rides r ON r.quote_id=q.id GROUP BY c.id,c.name ORDER BY c.name'),
      q("SELECT COALESCE(sum(q.fare_paise),0)::text AS amount FROM rides r JOIN quotes q ON q.id=r.quote_id WHERE r.status='completed'"),
    ]);
    sent(res, {
      bookingsByStatus: statuses.rows,
      bookingsByCategory: categories.rows,
      completedEstimatedFarePaise: total.rows[0].amount,
      revenueAvailable: false,
    });
  });

  api.get('/admin/health', admin, async (_, res) => {
    const [database, cache, coverage, tariffs] = await Promise.all([
      q('SELECT 1'),
      redis.ping(),
      q('SELECT count(*)::int AS count FROM service_zones WHERE enabled'),
      q('SELECT count(*)::int AS count FROM tariffs WHERE enabled'),
    ]);
    sent(res, {
      database: database.rowCount === 1 ? 'available' : 'unavailable',
      cache: cache === 'PONG' ? 'available' : 'unavailable',
      enabledServiceZones: coverage.rows[0].count,
      enabledTariffs: tariffs.rows[0].count,
    });
  });
}
