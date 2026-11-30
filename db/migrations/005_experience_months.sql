ALTER TABLE beauty_profiles ADD COLUMN experience_months int
  CHECK (experience_months IS NULL OR (role = 'master' AND experience_months BETWEEN 0 AND 120
    AND (experience_months < 12 OR experience_months % 12 = 0)));
