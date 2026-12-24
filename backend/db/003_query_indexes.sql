-- Query paths used by rider history, driver worklist, saved places and support.
CREATE INDEX IF NOT EXISTS rides_customer_recent_idx ON rides(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rides_driver_recent_idx ON rides(driver_id, created_at DESC) WHERE driver_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS rides_recent_idx ON rides(created_at DESC);
CREATE INDEX IF NOT EXISTS addresses_user_label_idx ON addresses(user_id, label);
CREATE INDEX IF NOT EXISTS ride_events_ride_recent_idx ON ride_events(ride_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_user_recent_idx ON support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_recent_idx ON support_tickets(created_at DESC);
CREATE INDEX IF NOT EXISTS users_customer_recent_idx ON users(created_at DESC) WHERE role='customer';
