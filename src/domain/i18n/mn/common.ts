// Апп-ын нийтлэг Монгол бичвэр (CLAUDE.md §8.9). Компонентод бичвэр хатуу бичихгүй — эндээс импортолно.
import type { ConnectionStatus } from '@/domain/types';

export const common = {
  appName: 'AERIS',
  buildingName: 'AERIS Tower',
  documentTitle: 'AERIS — Ухаалаг барилгын digital twin (симуляци)',
  /** Header-ийн симуляцийн товч (D116) — «СИМУЛЯЦИ» тэмдгийг орлоно (FR-M6: үргэлж харагдана) */
  simulationButton: 'Симуляци',
  simulationBadgeDescription:
    'Бүх утга браузер дотор үүсгэсэн симуляци. Жинхэнэ мэдрэгч холбогдоогүй.',
  placeholderNote: 'Дараагийн шатанд нэмэгдэнэ',
  loading: 'Ачаалж байна…',
  noData: 'Өгөгдөлгүй',
  lastValue: 'Сүүлийн утга',
  stale: 'Хуучирсан',
  dataIssue: 'Өгөгдлийн асуудал',
  buildingStatus: 'Барилгын төлөв',
  /** Утасны header-ийн богино шошго (D124) — бүтэн шошго дэлгэц уншигчид хэвээр */
  statusBarShort: {
    alerts: 'Дохио',
    autoMode: 'Автомат',
  },
  activeAlertCount: (count: number) => `${count} идэвхтэй дохио`,
  floorAlertCount: (count: number) => `${count} дохио`,
  noFloorSelected: '3D дээр эсвэл давхрын товчоор давхар сонгоно уу.',
  floorListHint: '↑/↓ — давхар солих, Home/End — эхний/сүүлийн давхар',
  /** Зөвхөн сонгосон давхрыг 3D-д харуулах товч (D108) */
  onlySelectedFloor: 'Зөвхөн энэ давхар',
  onlySelectedFloorHint: 'Эхлээд давхар сонгоно уу',
  /** Давхрын жагсаалтын өнгөний тайлбар (D108) */
  statusLegend: 'Өнгөний тайлбар',
  /** Бүсийн гарчгийн мөр (FR-M1): «Хэмжсэн: 09:10:00 · Холбогдсон» */
  measuredAt: 'Хэмжсэн',
  connection: {
    online: 'Холбогдсон',
    stale: 'Хуучирсан',
    offline: 'Холболтгүй',
  } satisfies Record<ConnectionStatus, string>,
  sensorsOffline: (count: number) => `${count} мэдрэгч холболтгүй`,
  sensorsStale: (count: number) => `${count} мэдрэгч хуучирсан`,
  /** «Сонгосон давхар» самбарын өрөөний нягт жагсаалт (D89) */
  rooms: {
    heading: 'Өрөөнүүд',
    /** Техникийн өрөө — зөвхөн хянаж, дохио өгнө; давхрын агааржуулалтад нөлөөлөхгүй */
    monitorOnly: 'Зөвхөн хяналт',
  },
  /** 3D барилга (FR-B9, §8.6, §8.7, D57). Орлуулах шалтгааны түлхүүр нь `Building3DFallbackReason`-тэй ижил. */
  building3d: {
    canvasLabel: 'AERIS Tower-ийн 3D загвар. Давхрыг давхрын жагсаалтаас ч сонгож болно.',
    loading: '3D загварыг ачаалж байна…',
    fallback: {
      'webgl-unavailable':
        'Энэ хөтөч эсвэл төхөөрөмж WebGL дэмжихгүй тул 3D загвар харагдахгүй. Давхрын жагсаалтыг ашиглана уу.',
      'context-lost':
        '3D дүрслэлийн холболт (WebGL context) тасарлаа. Давхрын жагсаалтыг ашиглах эсвэл дахин оролдоно уу.',
      'render-error':
        '3D загварыг зурахад алдаа гарлаа. Давхрын жагсаалтыг ашиглах эсвэл дахин оролдоно уу.',
    },
    retry: 'Дахин оролдох',
    /** Утсан дээр 3D-ийг анхдагчаар ачаалахгүй (§8.2, D52) — товч дарвал ачаална */
    deferredNote:
      'Утсан дээр 3D загварыг анхдагчаар ачаалахгүй. Давхрыг доорх давхрын жагсаалтаас сонгоно уу.',
    load: '3D харагдац ачаалах',
    /** «Reset view» (§8.9-ийн нэр томьёо, FR-B3) */
    resetView: 'Харагдацыг сэргээх',
    /** Сонгосон давхрын дотоод бүтцийн шошго (D87) */
    interior: {
      meeting: (number: number | null) =>
        number === null ? 'Хурлын өрөө' : `Хурлын өрөө ${number}`,
      director: 'Захирлын өрөө',
      workroom: 'Ажлын өрөө',
      storage: 'Агуулах',
      server: 'Сервер өрөө',
      restroom: 'Ариун цэврийн өрөө',
      kitchen: 'Гал тогоо',
      lift: 'Лифт',
      stair: 'Шат',
      /**
       * Гарцын тэмдэг англиар — олон улсын «EXIT» тэмдэгтэй ижил (хөгжүүлэгчийн шийдвэр, D87; §8.9-ийн зориуд
       * хийсэн үл хамаарал). Дэлгэц уншигчид Монголоор (`exitLabel`).
       */
      exit: 'EXIT',
      exitLabel: 'Яаралтай гарц',
    },
  },
  /** Гадна мэдрэгчийн байршил (§5.3) — үйл явдал ба дохионы бичвэрт */
  outdoorStation: 'Гадна цаг агаарын станц',
  /** Төлөвийн мөрийн симуляцийн удирдлага (FR-S1, §8.2, §8.5, §8.7, §8.9, D74) */
  simulation: {
    controlsLabel: 'Симуляцийн удирдлага',
    play: 'Үргэлжлүүлэх',
    pause: 'Түр зогсоох',
    speed: 'Хурд',
    speedOption: (speed: number) => `${speed}×`,
    live: 'ШУУД',
    paused: 'ТҮР ЗОГССОН',
  },
  /** Хандлагын график (FR-T1, §8.2, Phase 6c, D82) */
  trends: {
    metricLabel: 'Хэмжигдэхүүн',
    noFloor: 'Хандлагыг харахын тулд давхар сонгоно уу.',
    noData: 'Энэ хэмжигдэхүүнд зөв хэмжилт алга — өгөгдөлгүй.',
    chartLabel: (floorLabel: string, metricLabel: string) =>
      `${floorLabel}: ${metricLabel} — хандлагын график (давхрын хамгийн их утга)`,
    seriesNote: 'Давхрын хамгийн их утга, сүүлийн 5 минут (симуляцийн цаг)',
    latest: 'Сүүлийн',
    max: 'Хамгийн их',
    min: 'Хамгийн бага',
    noValue: 'Өгөгдөлгүй',
    thresholdsLabel: 'Босго',
    threshold: (side: 'high' | 'low', levelLabel: string, value: string) =>
      `${levelLabel} ${side === 'high' ? '≥' : '≤'} ${value}`,
  },
  /** Runtime-ийн командын татгалзлын шалтгаан (§9.4, §9.4.1, D71) */
  runtime: {
    notRunning: 'Симуляци ажиллахгүй байна — командыг гүйцэтгэх боломжгүй.',
    invalidSpeed: 'Дэмжигдээгүй хурд.',
    unknownSensor: (sensorId: string) => `Мэдрэгч олдсонгүй: ${sensorId}.`,
  },
  /** Шүүлтийн нээгддэг хэсэг (D101) */
  filters: {
    toggle: 'Шүүлт',
    activeCount: (count: number) => `${count} идэвхтэй`,
  },
  /** Самбарын error boundary (§8.7, §11.5, Phase 7c) */
  panelError: {
    message: 'Энэ хэсгийг харуулахад алдаа гарлаа. Бусад хэсэг хэвийн ажилласаар байна.',
    retry: 'Дахин оролдох',
  },
  /** Утасны табтай бүтэц (§8.2, D52, Phase 7b) */
  /** Ирмэгийн гулсах самбар (D121) — 3D гол, дэлгэрэнгүй зөвхөн гулсуулахад */
  drawer: {
    floors: 'Давхар',
    details: 'Дэлгэрэнгүй',
    close: (label: string) => `${label} хаах`,
    /** Зүүн ирмэгийн товчны тэмдэг: асуудалтай давхар байгаа (хаалттай үед ч) */
    floorsIssue: (count: number) => `${count} давхарт асуудал`,
  },
  /** Сонгосон давхрын нягт харагдац (D121) */
  floorView: {
    areaColumn: 'Бүс',
    /** Хүснэгтийн caption (дэлгэц уншигчид) */
    tableCaption: (floor: string) => `${floor} — бүс бүрийн мэдрэгчийн утга`,
    selectArea: (name: string) => `${name} — 3D дээр тодруулах`,
    airflow: 'Агаарын урсгал',
    airflowValue: (supply: string, exhaust: string) => `оруулах ${supply} · гаргах ${exhaust} м³/ц`,
    /** Сонгосон өрөөнд ногдох урсгал ба агаар солилт (D125) */
    areaAirflowSupply: (m3h: string, airChanges: string) =>
      `оруулах ${m3h} м³/ц · ${airChanges} удаа/ц`,
    /** Ариун цэврийн өрөө, гал тогоо — давхрын сэнснээс үл хамаарах тусдаа сэнс (D125) */
    areaAirflowExhaust: (m3h: string) => `тусдаа гаргах сэнс ${m3h} м³/ц`,
    /** Синтетик урсгал (D120) — хэмжилт биш гэдгийг үргэлж тэмдэглэнэ */
    simulated: 'симуляци',
    unknown: '—',
  },
  /** Баруун самбарын табууд (D121) */
  detailTabs: {
    label: 'Дэлгэрэнгүйн хэсэг',
    floor: 'Давхар',
    /** Хөгжүүлэгчийн хүсэлтээр «Төхөөрөмж» → «Сэнс» (D135): жагсаалтад сэнс ба хаалт */
    devices: 'Сэнс',
    alerts: 'Дохио',
    history: 'Түүх',
    sensors: 'Мэдрэгч',
    /** Ажиллаж буй дохионы тоо табын нэрийн хажууд (зөвхөн тоо > 0 үед) */
    alertsCount: (count: number) => `${count} ажиллаж буй дохио`,
  },
  regions: {
    building3d: 'Барилгын 3D загвар',
    floorList: 'Давхар',
    floorDetails: 'Сонгосон давхар',
    devices: 'Сэнс',
    alerts: 'Идэвхтэй дохио',
    trends: 'Хандлага',
    events: 'Үйл явдлын түүх',
    scenarios: 'Сценари',
    sensorEditor: 'Мэдрэгч засварлах',
  },
  /** Шууд холболт (WebSocket, D110) — header-т */
  realtime: {
    /** Дэлгэц уншигчид харагдах бичвэрийн өмнө (D117 — header-т богино бичвэр) */
    label: 'Шууд холболт',
    connecting: 'Холбогдож байна…',
    online: (clients: number) => (clients > 1 ? `${clients} дэлгэц` : 'Холбогдсон'),
    offline: 'Холболтгүй',
    title:
      'Өөр дэлгэцийн удирдлагын команд ба тохиргооны өөрчлөлт энд шууд ирнэ. Холболтгүй үед симуляци хэвээр ажиллана.',
  },
  /** Backend (Cloudflare Worker, D105)-тэй холболтын тэмдэг — header-т */
  server: {
    /** Апп эхлэхэд: барилгын өгөгдөл зөвхөн серверт (D106) */
    startupLoading: 'Барилгын өгөгдлийг серверээс ачаалж байна…',
    startupErrorTitle: 'Сервертэй холбогдож чадсангүй',
    startupErrorBody:
      'Барилгын өгөгдөл зөвхөн backend-д (API Worker) байдаг. Worker ажиллаж байгаа эсэхийг шалгаад дахин оролдоно уу.',
    startupErrorHint:
      'API: энэ хуудасны /api (локалд npm run dev:api эсвэл .env.local-ийн VITE_API_URL)',
    retry: 'Дахин оролдох',
  },
} as const;
