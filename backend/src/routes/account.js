import { reserveOtpSend } from '../otp-policy.js';
import {
  redis,
  q,
  tx,
  one,
  parse,
  uuid,
  phone,
  point,
  fail,
  auth,
  hash,
  token,
  otpDigest,
  safeEqual,
  cookieOptions,
  sessionCookie,
  limit,
  rate,
  within,
} from '../core.js';
import { deliverOtp } from '../providers.js';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
export function registerAccountRoutes(api, { customer, text, idParam, pagination, sent }) {
  api.post('/auth/otp/request', rate('otp-ip:v2', 5, 900), async (req, res) => {
    const b = parse(z.strictObject({ phone, channel: z.enum(['sms', 'whatsapp']) }), req.body);
    await limit('otp-phone:v2:' + hash(b.phone), 3, 900);
    if (!(await reserveOtpSend(redis, hash(b.phone))))
      fail(429, 'Wait 60 seconds before requesting another code');
    const id = randomUUID(),
      code = String(randomInt(100000, 1000000));
    await q(
      "INSERT INTO otp_challenges(id,phone,channel,digest,expires_at) VALUES($1,$2,$3,$4,now()+interval '5 minutes')",
      [id, b.phone, b.channel, otpDigest(id, code)],
    );
    try {
      await deliverOtp(b.channel, b.phone, code);
    } catch (e) {
      await q('UPDATE otp_challenges SET consumed_at=now() WHERE id=$1', [id]);
      throw e;
    }
    sent(res, { challengeId: id, expiresIn: 300, resendAfter: 60 }, 201);
  });
  api.post('/auth/otp/verify', rate('verify-ip', 30, 600), async (req, res) => {
    const b = parse(
      z.strictObject({ challengeId: uuid, code: z.string().regex(/^\d{6}$/) }),
      req.body,
    );
    const raw = token();
    const user = await tx(async (query) => {
      const c = one(
        await query(
          'SELECT *,expires_at>now() AS valid FROM otp_challenges WHERE id=$1 FOR UPDATE',
          [b.challengeId],
        ),
      );
      if (c) await limit('otp-verify-phone:' + hash(c.phone), 5, 600);
      if (!c || !c.valid || c.consumed_at || c.attempts >= 5) return null;
      await query('UPDATE otp_challenges SET attempts=attempts+1 WHERE id=$1', [c.id]);
      if (!safeEqual(c.digest, otpDigest(c.id, b.code))) return null;
      await query('UPDATE otp_challenges SET consumed_at=now() WHERE id=$1', [c.id]);
      const u = one(
        await query(
          'INSERT INTO users(phone) VALUES($1) ON CONFLICT(phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id,phone,role,name,email,disabled',
          [c.phone],
        ),
      );
      if (u.disabled) return null;
      const previous = req.cookies[sessionCookie];
      if (/^[a-f0-9]{64}$/.test(previous || ''))
        await query('DELETE FROM sessions WHERE token_hash=$1', [hash(previous)]);
      await query(
        "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",
        [hash(raw), u.id],
      );
      delete u.disabled;
      return u;
    });
    if (!user) fail(401, 'Invalid or expired verification code');
    res.cookie(sessionCookie, raw, { ...cookieOptions, maxAge: 7 * 86400000 });
    sent(res, { user });
  });
  api.post('/auth/logout', auth(), async (req, res) => {
    await q('DELETE FROM sessions WHERE token_hash=$1', [hash(req.cookies[sessionCookie])]);
    res.clearCookie(sessionCookie, cookieOptions);
    sent(res, { ok: true });
  });
  api.get('/me', auth(), (req, res) => sent(res, { user: req.user }));
  api.patch('/me', auth(), async (req, res) => {
    const b = parse(
      z.strictObject({ name: text(100), email: z.email().max(254).nullable() }),
      req.body,
    );
    sent(
      res,
      one(
        await q(
          'UPDATE users SET name=$1,email=$2 WHERE id=$3 RETURNING id,name,email,phone,role',
          [b.name, b.email, req.user.id],
        ),
      ),
    );
  });
  api.get('/me/addresses', customer, async (req, res) =>
    sent(
      res,
      (
        await q('SELECT id,label,address,lat,lng FROM addresses WHERE user_id=$1 ORDER BY label', [
          req.user.id,
        ])
      ).rows,
    ),
  );
  api.post('/me/addresses', customer, async (req, res) => {
    const b = parse(point.extend({ label: text(50) }), req.body);
    if (!(await within(b))) fail(422, 'Outside enabled service area');
    const a = await tx(async (t) => {
      await t('SELECT id FROM users WHERE id=$1 FOR UPDATE', [req.user.id]);
      if (
        Number(
          one(await t('SELECT count(*) FROM addresses WHERE user_id=$1', [req.user.id])).count,
        ) >= 20
      )
        fail(409, 'Address limit reached');
      return one(
        await t(
          'INSERT INTO addresses(user_id,label,address,lat,lng) VALUES($1,$2,$3,$4,$5) RETURNING id,label,address,lat,lng',
          [req.user.id, b.label, b.address, b.lat, b.lng],
        ),
      );
    });
    sent(res, a, 201);
  });
  api.delete('/me/addresses/:id', customer, async (req, res) => {
    await q('DELETE FROM addresses WHERE id=$1 AND user_id=$2', [idParam(req), req.user.id]);
    res.sendStatus(204);
  });
  api.post('/support', auth(), rate('support', 10, 3600), async (req, res) => {
    const b = parse(z.strictObject({ subject: text(120), message: text(2000) }), req.body);
    sent(
      res,
      one(
        await q(
          'INSERT INTO support_tickets(user_id,subject,message) VALUES($1,$2,$3) RETURNING id,status',
          [req.user.id, b.subject, b.message],
        ),
      ),
      201,
    );
  });
  api.get('/support', auth(), async (req, res) => {
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q(
          'SELECT id,subject,message,status,created_at FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',
          [req.user.id, p.limit, p.offset],
        )
      ).rows,
    );
  });
}
