import type { Place } from './types';

type Route = { pickup: Place; dropoff: Place };
type QuotePoint = Pick<Place, 'address' | 'lat' | 'lng'> & Partial<Pick<Place, 'placeId'>>;

export function createQuotePayload(route: Route): { pickup: QuotePoint; dropoff: QuotePoint };
