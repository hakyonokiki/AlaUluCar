CREATE TABLE users (
  id bigint PRIMARY KEY CHECK (id > 0),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  photo text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rides (
  id uuid PRIMARY KEY,
  driver_id bigint NOT NULL REFERENCES users(id),
  publish_key uuid NOT NULL,
  origin text NOT NULL,
  destination text NOT NULL CHECK (origin <> destination),
  origin_zone text NOT NULL,
  destination_zone text NOT NULL,
  pickup text NOT NULL,
  dropoff text NOT NULL,
  departure_at timestamptz NOT NULL,
  duration_minutes int NOT NULL CHECK (duration_minutes BETWEEN 5 AND 1440),
  price_kopecks int NOT NULL CHECK (price_kopecks BETWEEN 0 AND 5000000),
  capacity int NOT NULL CHECK (capacity BETWEEN 1 AND 4),
  mode text NOT NULL CHECK (mode IN ('instant', 'request')),
  vehicle text NOT NULL,
  note text NOT NULL DEFAULT '',
  stops text NOT NULL DEFAULT '',
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (driver_id, publish_key)
);
CREATE INDEX rides_departure_open ON rides(departure_at) WHERE cancelled_at IS NULL;
CREATE INDEX rides_route_open ON rides(origin, destination, departure_at) WHERE cancelled_at IS NULL;
CREATE INDEX rides_driver ON rides(driver_id, departure_at DESC);

CREATE TABLE bookings (
  id uuid PRIMARY KEY,
  ride_id uuid NOT NULL REFERENCES rides(id),
  passenger_id bigint NOT NULL REFERENCES users(id),
  seats int NOT NULL CHECK (seats BETWEEN 1 AND 4),
  status text NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_active_booking ON bookings(ride_id, passenger_id) WHERE status IN ('pending', 'confirmed');
CREATE INDEX bookings_passenger ON bookings(passenger_id, created_at DESC);
CREATE INDEX bookings_ride ON bookings(ride_id, created_at DESC);

CREATE TABLE conversations (
  id uuid PRIMARY KEY,
  ride_id uuid NOT NULL REFERENCES rides(id),
  passenger_id bigint NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ride_id, passenger_id)
);
CREATE INDEX conversations_passenger ON conversations(passenger_id);

CREATE TABLE messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id),
  sender_id bigint NOT NULL REFERENCES users(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conversation ON messages(conversation_id, id DESC);

CREATE TABLE reviews (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id),
  stars int NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
