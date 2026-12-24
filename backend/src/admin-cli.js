import { db, q, phone, parse } from './core.js';
try {
  const p = parse(phone, process.argv[2]);
  const r = await q(
    "INSERT INTO users(phone,role) VALUES($1,'admin') ON CONFLICT(phone) DO NOTHING RETURNING id",
    [p],
  );
  if (!r.rowCount) throw Error('Phone already registered; no role overwritten');
  console.log('Administrator created. Login using OTP:', r.rows[0].id);
} finally {
  await db.end();
}
