-- AERIS: мэдрэгчийн өгөгдлийн шахсан багц (D112).
-- Нэг мөр = 100 хүртэлх snapshot-ийн бүх мэдрэгчийн утга. Утга бүр 1 байт, мэдрэгчээр дараалсан delta, дараа нь
-- deflate-raw (`src/domain/telemetry/batch.ts`). 453 мэдрэгчийн 100 snapshot ≈ 45 KB түүхий → хэдэн KB.
CREATE TABLE sensor_layouts (
  id INTEGER PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES buildings (id) ON DELETE CASCADE,
  -- FNV-1a хэш (`layoutHash`) — editor мэдрэгч нэмэх/устгахад дараалал өөрчлөгдөнө
  layout_hash INTEGER NOT NULL,
  -- JSON: [{ id, metric }] — багцыг задлахад байт бүр аль мэдрэгчийнх болохыг заана
  sensors TEXT NOT NULL,
  UNIQUE (building_id, layout_hash)
);

CREATE TABLE reading_batches (
  id INTEGER PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES buildings (id) ON DELETE CASCADE,
  layout_id INTEGER NOT NULL REFERENCES sensor_layouts (id) ON DELETE CASCADE,
  -- Симуляцийн хугацаа (мс)
  started_at REAL NOT NULL,
  interval_ms INTEGER NOT NULL,
  frame_count INTEGER NOT NULL,
  sensor_count INTEGER NOT NULL,
  -- Шахахаас өмнөх хэмжээ (байт) — шахалтын харьцааг харуулахад
  raw_bytes INTEGER NOT NULL,
  -- deflate-raw шахсан record
  payload BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_reading_batches_building ON reading_batches (building_id, id);
