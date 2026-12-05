-- Index foreign key trip_id on ambulance_trip_customers to eliminate nested sequential scans on / (DailyOverview) and /kalender.
CREATE INDEX IF NOT EXISTS idx_ambulance_trip_customers_trip_id
  ON public.ambulance_trip_customers (trip_id);
ANALYZE public.ambulance_trip_customers;
