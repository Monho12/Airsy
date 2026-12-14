-- AERIS: тохиргоо унших query-ийн индексийг сайжруулна (D111).
-- Бүс ба төхөөрөмжийг давхар бүрт `sort_order`-оор эрэмбэлж уншдаг. Хуучин индекс зөвхөн `floor_id`-тай байсан тул
-- SQLite мөр бүрийг уншаад түр B-tree-д дахин эрэмбэлдэг байв. `(floor_id, sort_order)` индекс эрэмбийг шууд өгнө.
DROP INDEX IF EXISTS idx_areas_floor;
CREATE INDEX idx_areas_floor_order ON areas (floor_id, sort_order);

DROP INDEX IF EXISTS idx_devices_floor;
CREATE INDEX idx_devices_floor_order ON devices (floor_id, sort_order);
