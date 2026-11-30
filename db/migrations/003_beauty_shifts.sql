CREATE TABLE beauty_profiles (
  id uuid PRIMARY KEY,
  user_id bigint NOT NULL UNIQUE REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('master', 'salon')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  description text NOT NULL DEFAULT '',
  skills text NOT NULL DEFAULT '',
  experience int CHECK (experience BETWEEN 0 AND 70),
  address text NOT NULL DEFAULT '',
  photo_url text NOT NULL DEFAULT '',
  photo_data bytea,
  photo_type text CHECK (photo_type IN ('image/jpeg', 'image/png', 'image/webp')),
  photo_version uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'master' AND experience IS NOT NULL) OR (role = 'salon' AND experience IS NULL)),
  CHECK (photo_data IS NULL OR octet_length(photo_data) <= 800000)
);

CREATE TABLE beauty_shifts (
  id uuid PRIMARY KEY,
  salon_id uuid NOT NULL REFERENCES beauty_profiles(id),
  publish_key uuid NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  requirements text NOT NULL,
  station_id text NOT NULL,
  line_id text NOT NULL,
  address text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  pay int CHECK (pay BETWEEN 0 AND 1000000),
  capacity int NOT NULL CHECK (capacity BETWEEN 1 AND 20),
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, publish_key),
  CHECK (ends_at > starts_at AND ends_at - starts_at < interval '24 hours')
);
CREATE INDEX beauty_shifts_location ON beauty_shifts(station_id, starts_at) WHERE cancelled_at IS NULL;
CREATE INDEX beauty_shifts_line ON beauty_shifts(line_id, starts_at) WHERE cancelled_at IS NULL;
CREATE INDEX beauty_shifts_open ON beauty_shifts(starts_at) WHERE cancelled_at IS NULL;
CREATE INDEX beauty_shifts_salon ON beauty_shifts(salon_id, starts_at DESC);

CREATE TABLE beauty_applications (
  id uuid PRIMARY KEY,
  shift_id uuid NOT NULL REFERENCES beauty_shifts(id),
  master_id uuid NOT NULL REFERENCES beauty_profiles(id),
  status text NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shift_id, master_id)
);
CREATE INDEX beauty_applications_master ON beauty_applications(master_id, status);

CREATE TABLE beauty_reviews (
  application_id uuid NOT NULL REFERENCES beauty_applications(id),
  author_id uuid NOT NULL REFERENCES beauty_profiles(id),
  target_id uuid NOT NULL REFERENCES beauty_profiles(id),
  stars int NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text NOT NULL CHECK (char_length(comment) BETWEEN 1 AND 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, author_id),
  CHECK (author_id <> target_id)
);
CREATE INDEX beauty_reviews_target ON beauty_reviews(target_id, created_at DESC);
