CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text UNIQUE NOT NULL CHECK(phone ~ '^\\+91[6-9][0-9]{9}$'),
 role text NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','driver','admin')),
 name text NOT NULL DEFAULT '', email text, disabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), expires_at timestamptz NOT NULL);
CREATE INDEX sessions_exp ON sessions(expires_at);
CREATE TABLE otp_challenges (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text NOT NULL, channel text NOT NULL CHECK(channel IN ('sms','whatsapp')), digest text NOT NULL, attempts integer NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX otp_phone ON otp_challenges(phone,created_at);
CREATE TABLE service_zones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text UNIQUE NOT NULL, boundary geometry(MultiPolygon,4326) NOT NULL CHECK(ST_IsValid(boundary)), enabled boolean NOT NULL DEFAULT true);
CREATE INDEX zone_geo ON service_zones USING gist(boundary);
CREATE TABLE categories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE NOT NULL, name text NOT NULL, seats int NOT NULL CHECK(seats BETWEEN 1 AND 8), enabled boolean NOT NULL DEFAULT true);
CREATE TABLE tariffs(category_id uuid PRIMARY KEY REFERENCES categories(id), base_paise int NOT NULL CHECK(base_paise>=0), per_km_paise int NOT NULL CHECK(per_km_paise>=0), per_minute_paise int NOT NULL CHECK(per_minute_paise>=0), minimum_paise int NOT NULL CHECK(minimum_paise>=0), booking_fee_paise int NOT NULL CHECK(booking_fee_paise>=0), version int NOT NULL DEFAULT 1, enabled boolean NOT NULL DEFAULT false);
INSERT INTO categories(code,name,seats) VALUES ('hatchback','Hatchback',4),('sedan','Sedan',4),('suv','SUV',6);
-- Tariffs must be configured by an administrator. No fabricated competitor prices.
CREATE TABLE vehicles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), category_id uuid NOT NULL REFERENCES categories(id), registration text UNIQUE NOT NULL, model text NOT NULL, active boolean NOT NULL DEFAULT true);
CREATE TABLE drivers(user_id uuid PRIMARY KEY REFERENCES users(id), vehicle_id uuid UNIQUE REFERENCES vehicles(id), available boolean NOT NULL DEFAULT false, verified boolean NOT NULL DEFAULT false);
CREATE TABLE addresses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), label text NOT NULL, address text NOT NULL, lat double precision NOT NULL CHECK(lat BETWEEN -90 AND 90), lng double precision NOT NULL CHECK(lng BETWEEN -180 AND 180));
CREATE TABLE quotes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guest_hash text NOT NULL, category_id uuid NOT NULL REFERENCES categories(id), pickup jsonb NOT NULL, dropoff jsonb NOT NULL, distance_m int NOT NULL CHECK(distance_m>0), duration_s int NOT NULL CHECK(duration_s>0), fare_paise int NOT NULL CHECK(fare_paise>=0), tariff_snapshot jsonb NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX quote_exp ON quotes(expires_at);
CREATE TABLE rides(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid NOT NULL REFERENCES users(id), quote_id uuid UNIQUE NOT NULL REFERENCES quotes(id), driver_id uuid REFERENCES drivers(user_id), vehicle_id uuid REFERENCES vehicles(id), status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','assigned','driver_accepted','arrived','in_progress','completed','cancelled','expired','rejected')), deadline timestamptz NOT NULL DEFAULT now()+interval '30 minutes', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz, cancel_reason text);
CREATE UNIQUE INDEX one_active_driver ON rides(driver_id) WHERE status IN ('assigned','driver_accepted','arrived','in_progress');
CREATE UNIQUE INDEX one_active_vehicle ON rides(vehicle_id) WHERE status IN ('assigned','driver_accepted','arrived','in_progress');
CREATE UNIQUE INDEX one_active_customer ON rides(customer_id) WHERE status IN ('pending','accepted','assigned','driver_accepted','arrived','in_progress');
CREATE INDEX ride_queue ON rides(status,deadline);
CREATE TABLE ride_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ride_id uuid NOT NULL REFERENCES rides(id), actor_id uuid REFERENCES users(id), action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE ratings(ride_id uuid PRIMARY KEY REFERENCES rides(id), stars int NOT NULL CHECK(stars BETWEEN 1 AND 5), feedback text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE support_tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), subject text NOT NULL, message text NOT NULL, status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid REFERENCES users(id), action text NOT NULL, target_id uuid, created_at timestamptz NOT NULL DEFAULT now());
