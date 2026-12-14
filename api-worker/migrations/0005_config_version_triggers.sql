-- AERIS: өгөгдлийн санд шууд хийсэн өөрчлөлт ч 3D-д хүрнэ (D118).
-- Өмнө нь `config_version`-ийг зөвхөн мэдрэгчийн editor-ын API нэмэгдүүлдэг байв (D109, D111). `wrangler d1 execute`-ээр
-- давхар устгах гэх мэт шууд өөрчлөлт хувилбарыг өөрчилдөггүй тул cache ба браузер хуучин тохиргоогоо харуулсаар байв.
-- Тохиргоонд орох хүснэгт бүрийн INSERT/UPDATE/DELETE хувилбарыг +1 болгоно → ETag өөрчлөгдөж, браузер шинэ тохиргоо
-- татна. Давхар устгахад хүүхэд мөрүүд (бүс, мэдрэгч, төхөөрөмж) CASCADE-ээр устаж өөрсдийн trigger-ийг ажиллуулна —
-- давхрын мөр аль хэдийн устсан бол тэдний дэд query хоосон, хувилбарыг давхрын trigger нэмэгдүүлнэ.


CREATE TRIGGER trg_floors_insert_bump_config AFTER INSERT ON floors
BEGIN
  UPDATE buildings SET config_version = config_version + 1 WHERE id = NEW.building_id;
END;

CREATE TRIGGER trg_floors_update_bump_config AFTER UPDATE ON floors
BEGIN
  UPDATE buildings SET config_version = config_version + 1 WHERE id = NEW.building_id;
END;

CREATE TRIGGER trg_floors_delete_bump_config AFTER DELETE ON floors
BEGIN
  UPDATE buildings SET config_version = config_version + 1 WHERE id = OLD.building_id;
END;

CREATE TRIGGER trg_sensors_insert_bump_config AFTER INSERT ON sensors
BEGIN
  UPDATE buildings SET config_version = config_version + 1 WHERE id = NEW.building_id;
END;

CREATE TRIGGER trg_sensors_update_bump_config AFTER UPDATE ON sensors
BEGIN
  UPDATE buildings SET config_version = config_version + 1 WHERE id = NEW.building_id;
END;

CREATE TRIGGER trg_sensors_delete_bump_config AFTER DELETE ON sensors
BEGIN
  UPDATE buildings SET config_version = config_version + 1 WHERE id = OLD.building_id;
END;

CREATE TRIGGER trg_areas_insert_bump_config AFTER INSERT ON areas
BEGIN
  UPDATE buildings SET config_version = config_version + 1
   WHERE id = (SELECT building_id FROM floors WHERE id = NEW.floor_id);
END;

CREATE TRIGGER trg_areas_update_bump_config AFTER UPDATE ON areas
BEGIN
  UPDATE buildings SET config_version = config_version + 1
   WHERE id = (SELECT building_id FROM floors WHERE id = NEW.floor_id);
END;

CREATE TRIGGER trg_areas_delete_bump_config AFTER DELETE ON areas
BEGIN
  UPDATE buildings SET config_version = config_version + 1
   WHERE id = (SELECT building_id FROM floors WHERE id = OLD.floor_id);
END;

CREATE TRIGGER trg_devices_insert_bump_config AFTER INSERT ON devices
BEGIN
  UPDATE buildings SET config_version = config_version + 1
   WHERE id = (SELECT building_id FROM floors WHERE id = NEW.floor_id);
END;

CREATE TRIGGER trg_devices_update_bump_config AFTER UPDATE ON devices
BEGIN
  UPDATE buildings SET config_version = config_version + 1
   WHERE id = (SELECT building_id FROM floors WHERE id = NEW.floor_id);
END;

CREATE TRIGGER trg_devices_delete_bump_config AFTER DELETE ON devices
BEGIN
  UPDATE buildings SET config_version = config_version + 1
   WHERE id = (SELECT building_id FROM floors WHERE id = OLD.floor_id);
END;

-- Барилгын өөрийн тохиргоо (config_version-ийг өөрийг нь биш — давталтгүй)
CREATE TRIGGER trg_buildings_update_bump_config
AFTER UPDATE OF code, name, footprint_width, footprint_depth, floor_height, layout ON buildings
BEGIN
  UPDATE buildings SET config_version = config_version + 1 WHERE id = NEW.id;
END;
