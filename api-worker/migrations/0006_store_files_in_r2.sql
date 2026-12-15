-- AERIS: том файлыг R2-д, D1-д зөвхөн жижиг мөр (D133).
--
-- 1) Мэдрэгчийн шахсан багц: шинэ багцын бие R2-д (`payload_key`), D1-ийн `payload` хоосон BLOB (X'') болно.
--    Хуучин багцууд D1-д хэвээр (payload_key NULL) — задлахад аль алийг нь уншина.
ALTER TABLE reading_batches ADD COLUMN payload_key TEXT;
-- R2-д байгаа биеийн хэмжээ (байт); D1-д байгаа бол NULL (length(payload)-ийг ашиглана)
ALTER TABLE reading_batches ADD COLUMN payload_bytes INTEGER;

-- 2) Давхрын зураг (PNG/JPEG/WebP): файл нь R2-д, энд зөвхөн түлхүүр ба мэдээлэл. Тусдаа хүснэгт тул зураг солиход
--    барилгын тохиргооны хувилбар (config_version, 0005-ийн trigger) өөрчлөгдөхгүй — хуудсууд тохиргоогоо дахин
--    ачаалахгүй.
CREATE TABLE floor_plans (
  floor_id INTEGER PRIMARY KEY REFERENCES floors (id) ON DELETE CASCADE,
  object_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  -- R2-ийн ETag — GET-д If-None-Match таарвал R2-оос уншилгүй 304 буцаана
  etag TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
