function quotePoint({ address, lat, lng, placeId }) {
  return { address, lat, lng, ...(placeId ? { placeId } : {}) };
}

export function createQuotePayload(route) {
  return { pickup: quotePoint(route.pickup), dropoff: quotePoint(route.dropoff) };
}
