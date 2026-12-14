-- AERIS: барилгын өгөгдлийн хүснэгтүүд (D107). Cloudflare D1 (SQLite).
-- Бүх хүснэгт INTEGER анхдагч түлхүүртэй (тоон id). `code` нь CLAUDE.md §5.2-ын тогтвортой нэр (жишээ нь 'F07-A-co2'),
-- frontend-ийн domain ID хэвээр. Олон хэмжээст бүтэц (хана, агаарын зам гэх мэт) JSON бичвэрээр хадгална —
-- үүнээр хайлт хийдэггүй, зөвхөн бүтнээр нь уншдаг.

CREATE TABLE buildings (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  footprint_width REAL NOT NULL,
  footprint_depth REAL NOT NULL,
  floor_height REAL NOT NULL,
  -- JSON: { shafts, core, coreLayout, evacuationStairs } — зөвхөн 3D дүрслэлд
  layout TEXT NOT NULL,
  -- Тохиргоо өөрчлөгдөх бүрт 1-ээр нэмэгдэнэ (cache-ийг шинэчлэхэд, D111)
  config_version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE floors (
  id INTEGER PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES buildings (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  level INTEGER NOT NULL,
  name TEXT NOT NULL,
  usage TEXT NOT NULL,
  -- JSON: FloorVentilationLayout
  ventilation TEXT NOT NULL,
  -- JSON: FloorInteriorLayout
  interior TEXT NOT NULL,
  UNIQUE (building_id, code),
  UNIQUE (building_id, level)
);

CREATE TABLE areas (
  id INTEGER PRIMARY KEY,
  floor_id INTEGER NOT NULL REFERENCES floors (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  -- Давхар доторх дараалал (A, B, C…)
  sort_order INTEGER NOT NULL,
  name TEXT NOT NULL,
  -- JSON: Rect2D
  bounds TEXT NOT NULL,
  marker_x REAL NOT NULL,
  marker_y REAL NOT NULL,
  marker_z REAL NOT NULL,
  volume_m3 REAL NOT NULL,
  occupancy_capacity INTEGER NOT NULL,
  baseline_occupancy REAL NOT NULL,
  -- JSON: Record<MetricType, number>
  baseline TEXT NOT NULL,
  room_kind TEXT,
  control_role TEXT NOT NULL CHECK (control_role IN ('ventilation', 'monitorOnly')),
  UNIQUE (floor_id, code)
);

CREATE TABLE sensors (
  id INTEGER PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES buildings (id) ON DELETE CASCADE,
  -- Гадна мэдрэгчид NULL
  area_id INTEGER REFERENCES areas (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('temperature', 'co2', 'humidity', 'pm25', 'voc')),
  unit TEXT NOT NULL,
  location TEXT NOT NULL CHECK (location IN ('indoor', 'outdoor')),
  -- Барилга доторх дараалал (симуляци ижил дарааллаар уншина)
  sort_order INTEGER NOT NULL,
  UNIQUE (building_id, code)
);

CREATE TABLE devices (
  id INTEGER PRIMARY KEY,
  floor_id INTEGER NOT NULL REFERENCES floors (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('supply_fan', 'exhaust_fan', 'outdoor_air_damper')),
  sort_order INTEGER NOT NULL,
  UNIQUE (floor_id, code)
);

-- Гадаад түлхүүрийн индекс: барилгын тохиргоог унших query бүр эдгээрээр шүүнэ
CREATE INDEX idx_areas_floor ON areas (floor_id);
CREATE INDEX idx_sensors_building ON sensors (building_id, sort_order);
CREATE INDEX idx_sensors_area ON sensors (area_id);
CREATE INDEX idx_devices_floor ON devices (floor_id);
