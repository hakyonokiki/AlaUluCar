ALTER TABLE beauty_profiles
  ADD COLUMN specialties text[] NOT NULL DEFAULT '{}',
  ADD COLUMN extra_skills text NOT NULL DEFAULT '';

CREATE INDEX beauty_reviews_author ON beauty_reviews(author_id, created_at DESC);
