# AERIS API Worker — backend-ийн бүтэц

Cloudflare Worker дээрх REST API. Өгөгдөл D1 (SQLite) өгөгдлийн санд, шууд холболт Durable Object-д.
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

## Хавтас

```
api-worker/
├─ src/
│  ├─ index.ts            ← эхлэх цэг (16 мөр): хүсэлтийг app.ts руу өгнө, Durable Object-ийг экспортлоно
│  ├─ app.ts              ← хүсэлтийн pipeline: CORS → router → handler → алдааг нэг хэлбэрт
│  ├─ env.ts              ← Worker-ийн binding-ийн төрөл (DB, HUB, EDITOR_TOKEN, FRONTEND_ORIGINS)
│  ├─ errors.ts           ← ApiError(status, message) — аль ч давхаргаас шидэхэд { error } хариу болно
│  ├─ http/               ← HTTP-ийн ерөнхий хэрэгсэл (аль ч маршрутад хэрэглэнэ)
│  │  ├─ cors.ts          ← зөвшөөрсөн origin, CORS толгой
│  │  ├─ router.ts        ← маршрутын хүснэгт → handler; замын id шалгалт (400), method (405)
│  │  ├─ auth.ts          ← editor-ын түлхүүр (401/403)
│  │  ├─ request.ts       ← JSON/binary биеийг хэмжээтэй нь унших (400/413)
│  │  └─ responses.ts     ← json(), errorJson(), empty() — бүх хариу эндээс
│  ├─ routes/             ← URL → service (нэг файл = нэг нөөц)
│  │  ├─ index.ts         ← БҮХ маршрут нэг жагсаалтад
│  │  ├─ system.ts        ← /api, /api/health
│  │  ├─ buildings.ts     ← /api/buildings, /:id, /:id/config
│  │  ├─ sensors.ts       ← /api/buildings/:id/sensors[/:sensorId]
│  │  ├─ readings.ts      ← /api/buildings/:id/readings[/:batchId]
│  │  └─ realtime.ts      ← /api/buildings/:id/ws (WebSocket)
│  ├─ services/           ← бизнес логик (HTTP мэдэхгүй, SQL бичихгүй)
│  │  ├─ buildings.ts     ← жагсаалт, товч мэдээлэл
│  │  ├─ buildingConfig.ts← бүтэн тохиргоо + ETag/санах ойн cache
│  │  ├─ sensors.ts       ← мэдрэгч нэмэх/зөөх/устгахын дүрэм
│  │  ├─ readings.ts      ← шахсан өгөгдлийг шалгах, задлах
│  │  └─ realtime.ts      ← Worker → Durable Object дуудлага
│  ├─ db/                 ← зөвхөн SQL
│  │  ├─ d1.ts            ← D1-ийн хэрэглэдэг хэсгийн төрөл
│  │  ├─ buildings.ts     ← барилга, давхар, бүс, мэдрэгч, төхөөрөмжийг уншиж BuildingConfig угсрах
│  │  ├─ sensors.ts       ← мэдрэгчийн query
│  │  └─ readings.ts      ← шахсан багцын query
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
npm run dev:api                       # локал Worker → http://127.0.0.1:8787
```

Deploy, D1 үүсгэх, нууц түлхүүр: үндсэн [README.md](../README.md#backend-cloudflare-worker--d1-rest-api).
