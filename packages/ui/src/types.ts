export interface User {
  id: string;
  role: 'customer' | 'driver' | 'admin';
  name: string;
  phone: string;
  email: string | null;
}
export interface Place {
  address: string;
  lat: number;
  lng: number;
  placeId?: string;
  serviceable?: boolean;
}
export interface Prediction {
  placeId: string;
  text: string;
}
export interface Quote {
  quoteId: string;
  category: string;
  name: string;
  seats: number;
  farePaise: number;
  expiresAt: string;
  components?: Record<string, number>;
}
export interface QuoteResult {
  distanceM: number;
  durationS: number;
  encodedPolyline: string;
  options: Quote[];
  disclaimer: string;
}
export type RideStatus =
  | 'pending'
  | 'accepted'
  | 'assigned'
  | 'driver_accepted'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'expired'
  | 'rejected';
export interface Ride {
  id: string;
  status: RideStatus;
  pickup: Place;
  dropoff: Place;
  category: string;
  fare_paise: number;
  final_fare_paise?: number | null;
  driver_name?: string;
  vehicle_model?: string;
  registration?: string;
  deadline: string;
  created_at: string;
  encoded_polyline?: string;
  distance_m: number;
  duration_s: number;
}
export interface DriverLocation {
  lat: number;
  lng: number;
  accuracy: number;
  recordedAt: string;
}
export interface Tracking {
  status: RideStatus;
  location: DriverLocation | null;
}
export interface Category {
  id: string;
  code: string;
  name: string;
  seats: number;
  base_paise: number | null;
  per_km_paise: number | null;
  per_minute_paise: number | null;
  minimum_paise: number | null;
  booking_fee_paise: number | null;
  tariff_enabled: boolean;
}
export interface Driver {
  user_id: string;
  name: string;
  phone: string;
  vehicle_id: string | null;
  available: boolean;
  verified: boolean;
  registration: string;
}
export interface Vehicle {
  id: string;
  registration: string;
  model: string;
  category_id: string;
  active: boolean;
}
export interface Ticket {
  id: string;
  subject: string;
  message: string;
  status: 'open' | 'resolved';
}
