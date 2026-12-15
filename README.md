# AERIS: ухаалаг барилгын бодит цагийн Digital Twin

AERIS бол олон давхар барилгын агааржуулалт ба дотоод агаарын чанарыг (IAQ) хянах, бодит цагийн интерактив вэб апп.
Барилгыг 3D digital twin хэлбэрээр харуулна. Давхар бүрийн мэдрэгчийн утга шууд шинэчлэгдэж, дүрэмд суурилсан
удирдлага сэнс ба гадна агаарын хаалтыг автоматаар тохируулна. Систем шийдвэр бүрээ «Яагаад?» гэсэн тайлбартай
гаргана.

> ⚠️ **Энэ бол симуляци.** Бүх мэдрэгчийн утга браузер дотор үүснэ. Жинхэнэ мэдрэгч, төхөөрөмж байхгүй.
> Барилгын бүх өгөгдөл (давхар, өрөө, мэдрэгч, 3D байрлал) зөвхөн backend-д (Cloudflare Worker) байна — frontend
> эхлэхдээ REST API-аас авна. **Worker ажиллаагүй бол апп эхлэхгүй.**
> AERIS нь баталгаажсан барилгын удирдлагын систем биш, гал болон амь насны аюулгүй байдлын систем ч биш.

Репозиторийн нэр `Airsy`, бүтээгдэхүүний нэр **AERIS**. Advanced Web Development хичээлийн төсөл. UI бүхэлдээ
Монгол хэлээр.

## Юу харуулдаг вэ

- **3D барилга** (Three.js + React Three Fiber). Барилгыг эргүүлж, ойртуулж болно. Давхар, өрөө, мэдрэгчийг
  сонгоно. Cutaway нүүр, агаарын урсгалын шугам, өрөө, лифт, эвакуацийн шат харагдана.
- **Шууд мэдрэгчийн өгөгдөл.** 12 давхар, 90 бүс, 450 дотоод + 3 гадна мэдрэгч хэмжинэ: температур, CO₂, чийгшил,
  PM2.5, VOC индекс. Ижил seed-ээс эхэлбэл ажиллуулалт бүр яг ижил давтагдана.
- **Ангилал.** Утга бүр хэвийн / анхааруулга / ноцтой / холболтгүй / буруу утга гэж ангилагдана. Босго hysteresis-тэй.
  Холболтгүй мэдрэгчийг хэзээ ч 0 гэж үзэхгүй.
- **Автомат удирдлага.** Дүрэм тус бүр тэргүүлэх эрэмбэтэй. Debounce, барих хугацаа, гадна агаарын хязгаарлалт
  хэлбэлзлээс сэргийлнэ. Төхөөрөмж бүрийг гараар удирдаж, дараа нь автомат руу буцааж болно.
- **Дохио ба үйл явдлын түүх.** Дохиог шүүж, хүлээн авсан гэж тэмдэглэнэ. Системийн шийдвэр бүрийн тайлбар
  түүхэнд үлдэнэ.
- **8 үзүүлэх сценари ба 5 өрөөний сценари.** Сценари эхлэхэд тухайн давхар автоматаар сонгогдоно.
- **Бүх дэлгэцэд тохирно.** Desktop, таблет ба утсанд ажиллана (утсан дээр 4 табтай). Гараар бүрэн удирдана,
  дэлгэц уншигчид ноцтой дохиог мэдэгдэнэ, хөдөлгөөн багасгах тохиргоог дагана.

## Ажиллуулах

Шаардлага: **Node.js ≥ 24** (шалгасан: 24.13.0) ба npm 11.

```bash
npm ci          # dependency-г lock файлаар суулгана
npm run dev     # frontend → http://localhost:5173 (/api-г Vite deploy хийсэн Worker руу дамжуулна)
```

Апп (frontend + API нэг Worker-т, monolith): `https://aeris-api.oorgilmojo.workers.dev`.

| Скрипт                 | Үүрэг                                           |
| ---------------------- | ----------------------------------------------- |
| `npm run dev`          | Vite dev server                                 |
| `npm run build`        | Төрөл шалгаад production багц бүтээнэ (`dist/`) |
| `npm run preview`      | Бүтээсэн багцыг локалаар үзүүлнэ                |
| `npm run typecheck`    | TypeScript (strict) шалгалт                     |
| `npm run lint`         | ESLint, түүн дотор модулийн хилийн дүрэм        |
| `npm run format:check` | Prettier шалгалт                                |
| `npm run test:run`     | Бүх тест нэг удаа (Vitest: domain, UI, tooling) |
| `npm run deploy`       | Frontend build + Worker deploy (нэг апп)        |

### Backend (Cloudflare Worker + D1, REST API)

Бүрэлдэхүүн, өгөгдлийн загвар (ER диаграм) ба урсгалын диаграм: [docs/backend.md](docs/backend.md).

**Нэг апп (monolith, D132):** нэг Worker frontend-ийн файлуудыг (`dist/`) ба `/api/*`-г хоёуланг нь буцаана — frontend
API-г өөрийн хаягаар (`/api/...`) дууддаг, CORS хэрэггүй. Том файл (шахсан хэмжилт, давхрын зураг) R2-д, D1-д зөвхөн
жижиг мөр (D133). Дэлгэрэнгүй, зардлын тооцоо: [api-worker/README.md](api-worker/README.md).

Frontend static, барилгын өгөгдөлгүй. Эхлэхдээ `GET /api/buildings/1/config`-оос барилгын бүх тохиргоог авч, дараа нь л
симуляци ба 3D асна. Worker ажиллахгүй бол «Сервертэй холбогдож чадсангүй · Дахин оролдох» дэлгэц гарна. Header-т
«Сервер: холбогдсон · 12 давхар» гэж харагдана. Өгөгдөл D1 өгөгдлийн санд (CLAUDE.md §9.7); эх нь
`api-worker/src/seed/buildingData.ts` → `api-worker/seed.sql`.

Анх удаа (нэг удаа):

```bash
npm --prefix api-worker install                 # wrangler
cd api-worker
npx wrangler d1 create aeris-db                 # гарсан database_id-г wrangler.jsonc-д тавина
npm run db:migrate:remote                       # хүснэгтүүд
npm run db:seed:remote                          # AERIS Tower-ийн өгөгдөл
npx wrangler secret put EDITOR_TOKEN            # мэдрэгчийн editor-ын нууц түлхүүр (тавихгүй бол editor унтраалттай)
npx wrangler r2 bucket create aeris-files       # файлын сан (өмнө нь dashboard-оос R2-ийг идэвхжүүлнэ)
cd ..
npm run deploy                                  # frontend build + Worker (нэг апп) байршуулна
```

Шинэ migration нэмэгдсэн бол (жишээ нь `0006_store_files_in_r2.sql`) зөвхөн `npm --prefix api-worker run db:migrate:remote` ажиллуулна —
`db:seed:remote`-ийг дахин ажиллуулбал editor-оор хийсэн өөрчлөлт устаж анхны өгөгдөл руу буцна.

Локалд турших: `npm --prefix api-worker run db:migrate:local`, `npm --prefix api-worker run db:seed:local`, дараа нь
`npm run dev:api` (→ http://127.0.0.1:8787) ба `API_PROXY_TARGET=http://127.0.0.1:8787 npm run dev`. `npm run build`
хийсэн бол http://127.0.0.1:8787 дээр бүтэн апп (production-тэй адил нэг хаяг) нээгдэнэ. Локал editor-т
`api-worker/.dev.vars` файлд `EDITOR_TOKEN=...` гэж бичнэ (git-д орохгүй).
`buildingData.ts`-ийг өөрчилбөл `npm --prefix api-worker run db:seed:generate` ажиллуулж seed-ээ шинэчилнэ.

| Endpoint                                         | Хариу                                                  |
| ------------------------------------------------ | ------------------------------------------------------ |
| `GET /api/health`                                | `{ "ok": true }`                                       |
| `GET /api/buildings`                             | Барилгын жагсаалт (тоон id, нэр, давхрын тоо)          |
| `GET /api/buildings/:id`                         | Барилгын нэр, давхар бүрийн тоон id, нэр ба бүсийн тоо |
| `GET /api/buildings/:id/config`                  | Барилгын бүтэн тохиргоо (ETag; өөрчлөгдөөгүй бол 304)  |
| `GET /api/buildings/:id/sensors`                 | Мэдрэгчийн жагсаалт (тоон id, байрлал)                 |
| `POST /api/buildings/:id/sensors`                | Мэдрэгч нэмэх `{ areaCode, metric, position }` 🔑      |
| `PUT /api/buildings/:id/sensors/:sensorId`       | Мэдрэгч зөөх `{ position }` 🔑                         |
| `DELETE /api/buildings/:id/sensors/:sensorId`    | Мэдрэгч устгах 🔑                                      |
| `POST /api/buildings/:id/readings`               | 100 snapshot-ийн шахсан багц (binary) 🔑               |
| `GET /api/buildings/:id/readings`                | Сүүлийн багцууд (хэмжээ, шахалт)                       |
| `GET /api/buildings/:id/readings/:batchId`       | Багцыг задалж утгын цуваа (`?sensor=F07-A-co2`)        |
| `PUT /api/buildings/:id/floors/:floorId/plan`    | Давхрын зураг PNG/JPEG/WebP ≤ 5 MB (R2) 🔑             |
| `GET /api/buildings/:id/floors/:floorId/plan`    | Давхрын зураг (ETag; өөрчлөгдөөгүй бол 304)            |
| `DELETE /api/buildings/:id/floors/:floorId/plan` | Давхрын зураг устгах 🔑                                |

`GET /api/buildings/:id/ws` — шууд холболт (WebSocket, Durable Object): өөр дэлгэцийн удирдлагын команд ба
мэдрэгчийн өөрчлөлтийн мэдэгдэл. Header-т «Шууд холболт: N дэлгэц» гэж харагдана; холболтгүй үед симуляци хэвээр.

Мэдрэгчийн өгөгдлийн дараалал: editor-ын түлхүүр оруулсан хөтөч snapshot бүрийн утгыг цуглуулж, 100 болмогц утга бүрийг
1 байтаар шахаад нэг record болгон хадгална (453 мэдрэгч × 100 snapshot: JSON ~830 KB → ~5.7 KB).

🔑 — `Authorization: Bearer <EDITOR_TOKEN>` толгой шаардана. Dashboard-ын доод хэсгийн «Мэдрэгч засварлах» самбараас
түлхүүрээ оруулж, өрөө сонгоод «Нэмэх / Зөөх» дарж 3D дээр өрөөний шалан дээр дарна.

Хамгийн сайн нь WebGL2-той Chrome эсвэл Edge-ийн сүүлийн хувилбар. WebGL байхгүй бол 3D-ийн оронд 2D давхрын
жагсаалт харагдана.

## Архитектур

```
UI (React)           app/ · features/* · components/ui
   ▲ selector-оор уншина           │ runtime.dispatch(command)
Төлөв (Zustand)      store/: liveStore (snapshot), uiStore (сонголт, шүүлт)
   ▲ subscribe(snapshot)
Runtime хил          domain/runtime: AerisRuntime ← LocalSimulationRuntime (одоо) / RemoteRuntime (ирээдүй)
   ▲
Domain (цэвэр TS)    types · config · classification · simulation · control · alerts · events · scenarios · i18n
```

- **Domain давхарга** нь React, DOM, `Date.now()`, `Math.random()` хэрэглэдэггүй цэвэр TypeScript. Тиймээс
  удирдлагын дүрмийг браузергүйгээр тестлэж болно. Ирээдүйд энэ давхарга сервер дээр өөрчлөлтгүй ажиллах боломжтой.
- **UI симуляцитай шууд харьцахгүй.** UI зөвхөн `AerisRuntime` interface-ээр командаа илгээж, snapshot хүлээн
  авна. Ирээдүйд WebSocket backend нэмэхэд UI дахин бичигдэхгүй.
- Давхаргын хилийг ESLint (`eslint-plugin-boundaries`) сахиулна, зөрчлийг тусгай тест шалгана.

Шаардлага, дизайны систем, бүх шийдвэрийн бүртгэл [CLAUDE.md](./CLAUDE.md)-д бий. Энэ нь төслийн цорын ганц эх
сурвалж.

## Үзүүлэх скрипт (~8 минут)

1. **S1 Хэвийн ажиллагаа.** Барилгыг эргүүлж, 12 ба 2-р давхрыг сонгоно.
2. **S3 Өндөр CO₂** (2× хурдаар). 2-р давхрын агаар оруулах сэнсний «Яагаад?»-ыг нээнэ.
3. **S5 Гадна агаар муу.** Удирдлага «илүү цэвэр агаар» ба «гадна агаар бохир» гэсэн хоёр шаардлагын хооронд
   хэрхэн шийдвэр гаргаж байгааг харуулна.
4. **S7 Мэдрэгч салсан.** «Өгөгдөлгүй» нь 0 биш гэдэг ба нөөц горимыг харуулна.
5. **S6 Яаралтай байдал.** Доорх анхааруулгыг чангаар уншаад, яаралтай байдлыг дуусгана.
6. **S8 Сэргэлт** (5× хурдаар). Дохио шийдэгдэж буйг ба үйл явдлын түүхийг харуулна.

«Симуляцийг эхнээс нь» товч бүгдийг эхлэх төлөвт буцаана.

## Яаралтай байдлын анхааруулга

> Энэ бол сургалтын симуляци. Батлагдсан гал, утааны хамгаалалтын систем биш. Жинхэнэ гал мэдээллийн дохиолол,
> нүүлгэн шилжүүлэх журам, аврах албыг орлохгүй.

Босгын утгууд нь дотоод агаарын чанарын нийтлэг зөвлөмжөөс сэдэвлэсэн **прототипийн үзүүлэх утга**. Тэдгээр нь
хууль эрх зүйн эсвэл стандартын утга биш. Симуляцийн загвар нь дүрслэх зориулалттай, физикийн хувьд нарийн биш.

## Технологи

React 19 · TypeScript (strict) · Vite · Zustand · Three.js / React Three Fiber / Drei · Recharts · lucide-react ·
Vitest + React Testing Library · ESLint + Prettier. Яг ямар хувилбар суулгасан нь `package.json` ба CLAUDE.md-ийн
D8-д бий.
