# AERIS Worker — backend-ийн бүтэц

Cloudflare Worker дээрх **бүтэн апп (monolith)**: REST API, WebSocket ба frontend-ийн файлууд нэг Worker-аас, нэг хаягаар.
Жижиг өгөгдөл D1 (SQLite)-д, том файл R2-д, шууд холболт Durable Object-д.
Endpoint-уудын жагсаалт ба ER диаграм: [../docs/backend.md](../docs/backend.md), [../CLAUDE.md](../CLAUDE.md) §9.7.

## Нэг өгүүлбэрээр

Хүсэлт бүр **нэг замаар** явна: `index.ts` → `app.ts` → `http/router.ts` → `routes/*` → `services/*` → `db/*`.
Давхарга бүр нэг л ажилтай, зөвхөн доод давхаргаа дууддаг.

Ресторантай зүйрлэвэл:

| Давхарга    | Ресторанд     | Юу хийдэг                                                                |
| ----------- | ------------- | ------------------------------------------------------------------------ |
| `http/`     | Үүдний хаалга | CORS, URL задлах, эрх (түлхүүр) шалгах, хүсэлтийн бие унших, хариу бичих |
| `routes/`   | Зөөгч         | «Ямар URL ирвэл хэн рүү дамжуулах вэ» — хүснэгт; өөрөө тооцоо хийхгүй    |
| `services/` | Тогооч        | Бизнесийн дүрэм: оролт зөв эсэх, мэдрэгч өрөөнөөс гарах эсэх, давхардал  |
| `db/`       | Агуулах       | Бүх SQL зөвхөн энд. Мөрийг уншиж, бичнэ — дүрэм мэдэхгүй                 |

## Monolith: нэг апп, нэг хаяг (D132)

Өмнө нь хоёр тусдаа зүйл байсан: frontend — Cloudflare Pages (`airsy.pages.dev`), API — Worker
(`aeris-api.oorgilmojo.workers.dev`). Хоёр хаягтай тул браузер CORS шалгадаг, хоёр удаа deploy хийдэг байв.

Одоо **нэг Worker бүгдийг буцаана**:

```
https://aeris-api.oorgilmojo.workers.dev/              → index.html (React апп)
https://aeris-api.oorgilmojo.workers.dev/assets/…      → JS, CSS, фонт (build хийсэн dist/)
https://aeris-api.oorgilmojo.workers.dev/api/…         → энэ Worker-ийн код (src/app.ts)
https://aeris-api.oorgilmojo.workers.dev/api/…/ws      → WebSocket → Durable Object
```

- `wrangler.jsonc` → `assets`: `../dist` хавтсыг (root-д `npm run build`) Worker-тай хамт байршуулна. `/api` ба `/api/*`
  л Worker-ийн кодод очно (`run_worker_first`); бусад замд файл таарвал Cloudflare өөрөө буцаана — Worker ажиллахгүй,
  төлбөргүй, Worker-ийн өдрийн хүсэлтийн хязгаарт тоологдохгүй. Таараагүй зам → `index.html` (SPA).
- Frontend API-г `/api/...` гэж хуудасныхаа хаяг руу дуудна (`src/store/apiEndpoint.ts`, `VITE_API_URL` анхдагчаар
  хоосон) — CORS хэрэггүй. WebSocket-ийн хаягийг `location.origin`-оос гаргана.
- `http/cors.ts` Worker-ийн өөрийн хаягийг үргэлж зөвшөөрнө. `FRONTEND_ORIGINS` зөвхөн өөр хаягаас дуудахад үлдсэн:
  локал Vite (`localhost:5173`) ба хуучин Pages.
- Локал хөгжүүлэлт өөрчлөгдөөгүй: `npm run dev` (Vite, 5173) `/api`-г Worker руу дамжуулна (`vite.config.ts` →
  `server.proxy`, анхдагчаар deploy хийсэн Worker; локал Worker бол `API_PROXY_TARGET=http://127.0.0.1:8787`).

## Хадгалалт: хамгийн бага зардлаар (D133)

Зарчим: **D1-д зөвхөн жижиг, холбоотой мөр; том, олон байт R2-д.**

| Юу                                 | Хаана                                              | Хэмжээ                  |
| ---------------------------------- | -------------------------------------------------- | ----------------------- |
| Барилга, давхар, өрөө, мэдрэгч     | D1                                                 | ~600 мөр, хэдэн зуун KB |
| Шахсан хэмжилт (100 snapshot/багц) | бие нь R2 (`readings/…`), D1-д ~100 байт мөр       | ~5.7 KB/багц            |
| Давхрын зураг (PNG/JPEG/WebP)      | R2 (`floor-plans/…`), D1-д нэг мөр (`floor_plans`) | ≤ 5 MB/давхар           |

Яагаад хямд (Cloudflare-ийн үнэ, 2026-12-15-нд шалгасан):

- **Хадгалах үнэ:** R2 сард $0.0185/GB, D1 сард $0.75/GB — R2 ~40 дахин хямд. Үнэгүй хэсэг: R2 10 GB, D1 5 GB.
- **R2-ээс гадагш татах (egress) үнэгүй**, устгах үнэгүй. Бичих (Class A) сард 1 сая, унших (Class B) 10 сая үнэгүй.
- **Хэмжилт:** багц бүр R2-д 1 бичилт, D1-д 1 мөр бичиж хамгийн хуучныг 1 мөр устгана. Editor-ын түлхүүртэй нэг хөтөч
  1× хурдад 100 секундэд нэг багц илгээнэ — өдөрт ~860: R2 сард ~26 000 бичилт (үнэгүй хязгаарын 3%; 10× хурдад ч 26%),
  D1 өдөрт хэдэн мянган мөр (үнэгүй 100 000). Хадгалах тоо 500 → **20 000 багц**: ~115 MB R2 + ~3 MB D1, хоёулаа
  үнэгүй хэсэгт. D1-д BLOB-оор бол 500 багц (1× хурдад ~14 цаг) л багтааж байсан.
- **Давхрын зураг:** `GET` нь `ETag`-тэй; хөтөч дахин асуухад `If-None-Match` таарвал D1-ийн нэг мөр уншаад 304 —
  R2-д огт хандахгүй. Зураг солиход хуучин файл устгагдана.
- **R2 холбоогүй бол** (тест, локал): хэмжилт хуучин аргаар D1-д хадгалагдана, давхрын зурагны endpoint 503.
- Багцыг дахин нэгтгэх (цаг/өдрийн дундаж) хийгээгүй — нэг байт + deflate аль хэдийн 1 MB JSON-ийг ~5.7 KB болгодог тул
  одоогоор шаардлагагүй. Олон сарын түүх хэрэгтэй болбол дараагийн алхам.

## Хавтас

```
api-worker/
├─ src/
│  ├─ index.ts            ← эхлэх цэг (16 мөр): хүсэлтийг app.ts руу өгнө, Durable Object-ийг экспортлоно
│  ├─ app.ts              ← хүсэлтийн pipeline: CORS → router → handler → алдааг нэг хэлбэрт
│  ├─ env.ts              ← Worker-ийн binding-ийн төрөл (DB, FILES, HUB, EDITOR_TOKEN, FRONTEND_ORIGINS)
│  ├─ errors.ts           ← ApiError(status, message) — аль ч давхаргаас шидэхэд { error } хариу болно
│  ├─ http/               ← HTTP-ийн ерөнхий хэрэгсэл (аль ч маршрутад хэрэглэнэ)
│  │  ├─ cors.ts          ← зөвшөөрсөн origin, CORS толгой
│  │  ├─ router.ts        ← маршрутын хүснэгт → handler; замын id шалгалт (400), method (405)
│  │  ├─ auth.ts          ← editor-ын түлхүүр (401/403)
│  │  ├─ request.ts       ← JSON/binary биеийг хэмжээтэй нь унших (400/413)
│  │  └─ responses.ts     ← json(), errorJson(), empty(), file() — бүх хариу эндээс
│  ├─ routes/             ← URL → service (нэг файл = нэг нөөц)
│  │  ├─ index.ts         ← БҮХ маршрут нэг жагсаалтад
│  │  ├─ system.ts        ← /api, /api/health
│  │  ├─ buildings.ts     ← /api/buildings, /:id, /:id/config
│  │  ├─ floorPlans.ts    ← /api/buildings/:id/floors/:floorId/plan (давхрын зураг)
│  │  ├─ sensors.ts       ← /api/buildings/:id/sensors[/:sensorId]
│  │  ├─ readings.ts      ← /api/buildings/:id/readings[/:batchId]
│  │  └─ realtime.ts      ← /api/buildings/:id/ws (WebSocket)
│  ├─ services/           ← бизнес логик (HTTP мэдэхгүй, SQL бичихгүй)
│  │  ├─ buildings.ts     ← жагсаалт, товч мэдээлэл
│  │  ├─ buildingConfig.ts← бүтэн тохиргоо + ETag/санах ойн cache
│  │  ├─ floorPlans.ts    ← зургийн төрөл (эхний байтаар), хэмжээ, R2 ↔ D1
│  │  ├─ sensors.ts       ← мэдрэгч нэмэх/зөөх/устгахын дүрэм
│  │  ├─ readings.ts      ← шахсан өгөгдлийг шалгах, R2-д хадгалах, задлах
│  │  └─ realtime.ts      ← Worker → Durable Object дуудлага
│  ├─ db/                 ← зөвхөн SQL
│  │  ├─ d1.ts            ← D1-ийн хэрэглэдэг хэсгийн төрөл
│  │  ├─ buildings.ts     ← барилга, давхар, бүс, мэдрэгч, төхөөрөмжийг уншиж BuildingConfig угсрах
│  │  ├─ floorPlans.ts    ← давхрын зургийн мөр
│  │  ├─ sensors.ts       ← мэдрэгчийн query
│  │  └─ readings.ts      ← шахсан багцын query
│  ├─ storage/r2.ts       ← R2-ийн хэрэглэдэг хэсгийн төрөл, олон файл устгах
│  ├─ realtime/           ← шууд холболт
│  │  ├─ hubCore.ts       ← цэвэр логик (клиентүүдэд тараах, хурдны хязгаар) — Node-д тестлэнэ
│  │  └─ buildingHub.ts   ← Durable Object (барилга бүрт нэг), логикийг hubCore-д даалгана
│  ├─ seed/               ← анхны өгөгдөл: buildingData.ts → seed.sql
│  └─ lib/compression.ts  ← deflate-raw шахалт
├─ migrations/            ← D1 хүснэгтийн өөрчлөлт, дугаараар
├─ seed.sql               ← үүсгэсэн файл (гараар засахгүй)
└─ test/                  ← node:sqlite дээрх жинхэнэ SQL-тэй тест (Cloudflare хэрэггүй)
```

## Нэг хүсэлтийн аялал

`PUT /api/buildings/1/sensors/42` (мэдрэгч зөөх):

1. `index.ts` → `app.ts`: Origin зөвшөөрөгдсөн эсэх (CORS).
2. `http/router.ts`: зам `/api/buildings/:buildingId/sensors/:sensorId`-тэй таарав. `1`, `42` тоо мөн үү? (биш бол 400).
   `PUT` зөвшөөрөгдсөн үү? (биш бол 405).
3. `routes/sensors.ts`: түлхүүр (`http/auth.ts`, 401/403) → JSON бие (`http/request.ts`, 400/413) → service.
4. `services/sensors.ts`: байрлал тоо мөн үү (400), мэдрэгч байгаа юу (404), өрөөн дотор уу (422).
5. `db/sensors.ts`: `UPDATE sensors …` ба хувилбар +1 — нэг transaction.
6. Буцахдаа `routes/sensors.ts` бусад клиентэд WebSocket-оор мэдэгдээд `json(..., 200)` буцаана.

Аль ч алхамд `throw new ApiError(422, 'Position is outside the area')` гэвэл `app.ts` түүнийг
`{ "error": "Position is outside the area" }` хариу болгоно. Санаандгүй алдаа бол 500, дотоод мэдээлэлгүй (лог-д бүтнээр).

## Дүрэм (тестээр шалгагдана — `test/structure.test.ts`)

- SQL (`.prepare(`) зөвхөн `db/`-д.
- `services/` ба `db/` HTTP хариу үүсгэхгүй — тиймээс логикийг HTTP-гүйгээр тестлэж болно.
- `db/` дээд давхаргыг (`services`, `routes`, `http`) импортлохгүй.
- R2 (`storage/`)-д зөвхөн `services/` хандана.
- `index.ts` зөвхөн эхлэх цэг.

## Шинэ endpoint нэмэх

1. SQL хэрэгтэй бол `db/<нөөц>.ts`-д функц.
2. Дүрэм, шалгалт `services/<нөөц>.ts`-д; алдааг `ApiError`-оор.
3. `routes/<нөөц>.ts`-д `{ path, handlers: { GET: … } }` нэмээд `routes/index.ts`-д бүртгэнэ.
4. `test/`-д тест.

## Ажиллуулах

```bash
npm --prefix api-worker install       # wrangler
npm run test:run -- --project api     # backend-ийн тест (repo-ийн үндсэн хавтаснаас)
npm run dev:api                       # локал Worker → http://127.0.0.1:8787 (`npm run build` хийсэн бол апп ч бас)
npm run deploy                        # root-оос: frontend build + Worker deploy (нэг команд)
```

### Анх удаа R2 бэлдэх (нэг удаа)

1. Cloudflare dashboard → **R2** → идэвхжүүлэх (R2 subscription). Үнэгүй хэсэгтэй ч төлбөрийн карт асууж магадгүй.
2. Bucket үүсгэх ба шинэ хүснэгт:

```bash
cd api-worker
npx wrangler r2 bucket create aeris-files     # wrangler.jsonc-ийн bucket_name
npm run db:migrate:remote                     # 0006: reading_batches-д payload_key, floor_plans хүснэгт
cd ..
npm run deploy
```

Deploy, D1 үүсгэх, нууц түлхүүр: үндсэн [README.md](../README.md#backend-cloudflare-worker--d1-rest-api).
