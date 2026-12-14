-- Мэдрэгчийн байрлал (D109, хөгжүүлэгчийн хүсэлт: «сенсоруудыг editor хүссэн газраа дарж тавьдаг болгох;
-- database дээрээс түүний байрлалын хэмжээг авна»). Давхрын локал координат, метр (§5.1.1 — markerPosition-той ижил).
-- NULL — editor-оор байрлуулаагүй: мэдрэгч бүсийн тэмдгийн байрлалд (markerPosition) харагдана.
ALTER TABLE sensors ADD COLUMN position_x REAL;
ALTER TABLE sensors ADD COLUMN position_y REAL;
ALTER TABLE sensors ADD COLUMN position_z REAL;

-- Барилгын тохиргооны хувилбар: editor-ын өөрчлөлт бүрт +1 (frontend ба WebSocket-ийн мэдэгдэлд, D110–D111)
-- (`buildings.config_version` 0001-д аль хэдийн бий — энд нэмэх зүйлгүй.)
