# AERIS backend-ийн загвар (Phase 8, D107–D133)

Cloudflare Worker (`api-worker/`) + D1 (SQLite) + R2 (файл) + нэг Durable Object (`BuildingHub`). Нэг Worker нь
frontend-ийн файлуудыг ч буцаана — нэг апп, нэг хаяг (D132). Симуляци хэрэглэгчийн хөтөч бүрт
ажилладаг (§1.3); backend нь барилгын тохиргоо, мэдрэгчийн байрлал, шахсан өгөгдлийг хадгалж, клиентүүдийг холбоно.
Дэлгэрэнгүй шийдвэр: CLAUDE.md §9.7 ба Хавсралт B (D107–D112).

## Бүрэлдэхүүн

```mermaid
flowchart LR
  subgraph Browser["Хөтөч (клиент бүр)"]
    UI["React UI"]
    SIM["LocalSimulationRuntime"]
    REC["TelemetryRecorder<br/>(зөвхөн editor-ын түлхүүртэй)"]
    RT["RealtimeClient"]
  end
  subgraph CF["Cloudflare (нэг хаяг)"]
    A["Static assets<br/>dist/ (index.html, JS, CSS)"]
    W["Worker<br/>/api/*"]
    D1[("D1<br/>жижиг мөр")]
    R2[("R2<br/>хэмжилтийн бие, зураг")]
    HUB["BuildingHub<br/>Durable Object"]
  end
  UI -- "GET / (апп)" --> A
  UI -- "GET /config (ETag)" --> W
  UI -- "POST/PUT/DELETE /sensors 🔑" --> W
  REC -- "POST /readings 🔑 (binary)" --> W
  RT <-- "WebSocket /ws" --> HUB
  W --> D1
  W --> R2
  W -- "/notify config-changed" --> HUB
  SIM --> UI
  SIM --> REC
```

## Өгөгдлийн загвар (D1)

```mermaid
erDiagram
  buildings ||--o{ floors : "давхар"
  floors ||--o{ areas : "бүс/өрөө"
  floors ||--o{ devices : "сэнс, хаалт"
  buildings ||--o{ sensors : "мэдрэгч"
  areas |o--o{ sensors : "дотор (гадна бол NULL)"
  buildings ||--o{ sensor_layouts : "мэдрэгчийн дараалал"
  buildings ||--o{ reading_batches : "шахсан өгөгдөл"
  sensor_layouts ||--o{ reading_batches : "задлах түлхүүр"
  floors ||--o| floor_plans : "давхрын зураг (R2)"

  buildings {
    INTEGER id PK
    TEXT code UK "aeris-tower"
    REAL floor_height
    TEXT layout "JSON: босоо ам, гол цөм"
    INTEGER config_version "өөрчлөлт бүрт +1 — ETag"
  }
  floors {
    INTEGER id PK
    INTEGER building_id FK
    TEXT code "F07"
    INTEGER level
    TEXT ventilation "JSON"
    TEXT interior "JSON"
  }
  areas {
    INTEGER id PK
    INTEGER floor_id FK
    TEXT code "F07-A"
    INTEGER sort_order
    TEXT bounds "JSON Rect2D"
    TEXT control_role
  }
  sensors {
    INTEGER id PK
    INTEGER building_id FK
    INTEGER area_id FK "NULL — гадна"
    TEXT code "F07-A-co2"
    TEXT metric
    REAL position_x "NULL — байрлуулаагүй"
    INTEGER sort_order
  }
  devices {
    INTEGER id PK
    INTEGER floor_id FK
    TEXT code "F07-SF"
    TEXT kind
  }
  sensor_layouts {
    INTEGER id PK
    INTEGER building_id FK
    INTEGER layout_hash UK "FNV-1a"
    TEXT sensors "JSON [{id, metric}]"
  }
  reading_batches {
    INTEGER id PK
    INTEGER building_id FK
    INTEGER layout_id FK
    REAL started_at "симуляцийн мс"
    INTEGER frame_count "≤ 100"
    INTEGER raw_bytes
    BLOB payload "deflate-raw; R2-д бол X''"
    TEXT payload_key "R2-ийн түлхүүр (D133)"
    INTEGER payload_bytes
  }
  floor_plans {
    INTEGER floor_id PK
    TEXT object_key "R2-ийн түлхүүр"
    TEXT content_type
    INTEGER bytes
    TEXT etag
  }
```

Тоон id нь өгөгдлийн сан ба REST хаягт (`/api/buildings/1/sensors/42`), `code` нь frontend-ийн domain ID (§5.2).
Бүх гадаад түлхүүр `ON DELETE CASCADE`.

## Урсгал

### Апп эхлэх, тохиргоо ачаалах (D107, D111)

```mermaid
sequenceDiagram
  participant B as Хөтөч
  participant W as Worker
  participant D as D1
  B->>W: GET /api/buildings/1/config (If-None-Match: "cfg-1-4")
  W->>D: SELECT config_version (1 мөр)
  alt хувилбар ижил
    W-->>B: 304, бие хоосон
  else isolate-ийн санах ойд энэ хувилбар бий
    W-->>B: 200 (дахин угсрахгүй)
  else
    W->>D: batch: 5 SELECT
    W-->>B: 200 + ETag "cfg-1-5"
  end
```

### Мэдрэгч засах → бусад дэлгэц шинэчлэгдэх (D109, D110)

```mermaid
sequenceDiagram
  participant E as Editor-ын хөтөч
  participant W as Worker
  participant D as D1
  participant H as BuildingHub
  participant O as Бусад хөтөч
  E->>W: PUT /sensors/42 { position } 🔑 X-Client-Id
  W->>D: шалгах (өрөөний хүрээ) + UPDATE + config_version+1
  W->>H: /notify { configVersion, exceptClientId }
  H-->>O: config-changed
  O->>W: GET /config → шинэ тохиргоо, симуляци дахин эхэлнэ
  W-->>E: 200 → өөрөө дахин ачаална
```

### Мэдрэгчийн өгөгдлийн дараалал (D112)

```mermaid
sequenceDiagram
  participant S as Симуляци
  participant R as TelemetryRecorder
  participant W as Worker
  participant D as D1
  participant F as R2
  loop snapshot бүр
    S->>R: 453 утга
  end
  Note over R: 100 snapshot → утга бүр 1 байт,<br/>мэдрэгчээр delta, deflate-raw<br/>827 KB JSON → 5.7 KB
  R->>W: POST /readings 🔑 (binary)
  W->>W: задлах (хязгаартай), толгой, дарааллын хэш шалгах
  W->>F: PUT readings/1/<uuid>.bin (~5.7 KB)
  W->>D: INSERT мөр (~100 B) + хуучны түлхүүр + DELETE, сүүлийн 20 000
  W->>F: хуучин файлуудыг устгах (үнэгүй)
  W-->>R: 201 { bytes, rawBytes }
```

## Нэг байтын формат (`src/domain/telemetry/batch.ts`)

| Байт  | Талбар      | Тайлбар                                                                |
| ----- | ----------- | ---------------------------------------------------------------------- |
| 0–1   | `AQ`        | магик                                                                  |
| 2     | хувилбар    | 1                                                                      |
| 3     | flags       | 1 = delta                                                              |
| 4–7   | layoutHash  | мэдрэгчийн дарааллын FNV-1a (u32)                                      |
| 8–9   | sensorCount | u16                                                                    |
| 10–11 | frameCount  | u16, ≤ 100                                                             |
| 12–15 | intervalMs  | u32                                                                    |
| 16–23 | startedAt   | f64, симуляцийн мс                                                     |
| 24…   | өгөгдөл     | мэдрэгч бүрийн `frameCount` байт: эхнийх код, бусад нь зөрүү (mod 256) |

Код: 0…254 утга (хэмжигдэхүүн бүрт хэсэгчилсэн шугаман муж, `quantize.ts`), 255 — утга байхгүй.

## Аюулгүй байдал

- Бичих бүх хүсэлт `Authorization: Bearer <EDITOR_TOKEN>` (Worker secret, тогтмол хугацааны харьцуулалт); тавиагүй бол 403.
- CORS ба WebSocket-ийн Origin: Worker-ийн өөрийн хаяг (monolith) эсвэл `FRONTEND_ORIGINS`.
- Давхрын зураг зөвхөн PNG/JPEG/WebP (эхний байтаар), ≤ 5 MB, `X-Content-Type-Options: nosniff`.
- Биеийн хязгаар: JSON 4 KB, шахсан өгөгдөл 64 KB, задрах хэмжээ мэдрэгчийн тоогоор хязгаартай.
- WebSocket: мессеж ≤ 2 KB, клиент бүрт 10 секундэд 20.
