import {
  q,
  tx,
  one,
  parse,
  point,
  fail,
  guest,
  limit,
  rate,
  within,
  calculateFare,
} from '../core.js';
import { route } from '../providers.js';
import { z } from 'zod';
export function registerQuotesRoutes(api, { sent }) {
  api.post('/quotes', rate('quotes', 10, 60), async (req, res) => {
    const b = parse(z.strictObject({ pickup: point, dropoff: point }), req.body);
    if (!(await within(b.pickup)) || !(await within(b.dropoff)))
      fail(422, 'Pickup and drop must be within configured service area');
    const tariffs = (
      await q(
        'SELECT t.*,c.code,c.name,c.seats FROM tariffs t JOIN categories c ON c.id=t.category_id WHERE c.enabled AND t.enabled',
      )
    ).rows;
    if (!tariffs.length) fail(503, 'Pricing not configured');
    const r = await route(b.pickup, b.dropoff),
      g = guest(req, res);
    const options = await tx(async (query) => {
      const out = [];
      for (const t of tariffs) {
        let priced;
        try {
          priced = calculateFare(t, r.distanceM, r.durationS);
        } catch (error) {
          if (error instanceof RangeError) fail(422, error.message);
          throw error;
        }
        const price = priced.totalPaise;
        if (price > 2147483647) fail(422, 'Fare exceeds limit');
        const quote = one(
          await query(
            "INSERT INTO quotes(guest_hash,category_id,pickup,dropoff,distance_m,duration_s,fare_paise,tariff_snapshot,encoded_polyline,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '10 minutes') RETURNING id,expires_at",
            [
              g,
              t.category_id,
              b.pickup,
              b.dropoff,
              r.distanceM,
              r.durationS,
              price,
              t,
              r.encodedPolyline,
            ],
          ),
        );
        out.push({
          quoteId: quote.id,
          expiresAt: quote.expires_at,
          category: t.code,
          name: t.name,
          seats: t.seats,
          farePaise: price,
          currency: 'INR',
          components: priced.components,
          tariffVersion: priced.tariffVersion,
          excluded: priced.excluded,
        });
      }
      return out;
    });
    sent(
      res,
      {
        ...r,
        options,
        disclaimer:
          'Estimated fare; tolls, parking and applicable taxes are not calculated by this MVP.',
      },
      201,
    );
  });
}
