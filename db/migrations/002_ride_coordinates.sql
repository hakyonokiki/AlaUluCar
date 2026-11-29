ALTER TABLE rides
  ADD COLUMN pickup_lat double precision,
  ADD COLUMN pickup_lon double precision,
  ADD COLUMN dropoff_lat double precision,
  ADD COLUMN dropoff_lon double precision,
  ADD CONSTRAINT pickup_coordinates_valid CHECK (
    (pickup_lat IS NULL AND pickup_lon IS NULL)
    OR (pickup_lat IS NOT NULL AND pickup_lon IS NOT NULL AND pickup_lat BETWEEN -90 AND 90 AND pickup_lon BETWEEN -180 AND 180)
  ),
  ADD CONSTRAINT dropoff_coordinates_valid CHECK (
    (dropoff_lat IS NULL AND dropoff_lon IS NULL)
    OR (dropoff_lat IS NOT NULL AND dropoff_lon IS NOT NULL AND dropoff_lat BETWEEN -90 AND 90 AND dropoff_lon BETWEEN -180 AND 180)
  );
