import { z } from 'zod';
import { parse, uuid, rate, q, within } from '../core.js';
import { requireServiceArea } from '../service-area.js';
import { autocomplete, place } from '../providers.js';
export function registerPlaceRoutes(api) {
  api.post('/places/autocomplete', rate('places', 35, 60), async (req, res) => {
    const b = parse(
      z.strictObject({ input: z.string().trim().min(1).max(180), sessionToken: uuid }),
      req.body,
    );
    res.json(await autocomplete(b.input, b.sessionToken));
  });
  api.post('/places/details', rate('details', 15, 60), async (req, res) => {
    const b = parse(
      z.strictObject({ placeId: z.string().regex(/^[A-Za-z0-9_-]{1,250}$/), sessionToken: uuid }),
      req.body,
    );
    await requireServiceArea(q);
    const p = await place(b.placeId, b.sessionToken);
    res.json({ ...p, serviceable: await within(p) });
  });
}
