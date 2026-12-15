// Агаарын урсгалын чиглэл өрөө бүрийн зориулалтаар (D128). Цэвэр тооцоо — WebGL-гүй тестлэгдэнэ.
// Барилгын өгөгдлийн (backend, D106) `airflowPaths` нь давхар бүрт ижил «зүүнээс баруун» нум байсан тул 3D-д бүх давхар
// нэг чиглэлтэй харагддаг байв. Энд замыг бүсийн хэмжээ, хаалга, босоо суваг ба зориулалтаас тооцно — backend өөрчлөгдөхгүй
// (D125-ийн профайлтай адил: ижил тохиргоо → ижил зам). Агааржуулалтын инженерийн ердийн шийдлээр:
// - оффис, лоунж (холих): таазны диффузороос ажлын бүс рүү бууж, коридорын хаалга руу (таазны буцах сувагт) гарна;
// - лобби (шилжүүлэх): фасадын доод сараалжаас шалаар мөлхөж, дулаанаар дээш хөөрч таазны буцах сараалж руу;
// - хурлын танхим (шилжүүлэх): хоёр үзүүрийн доод сараалжаас төв рүү нийлж, хүний дулаанаар дээш;
// - кафе: таазаас хоолны хэсгийн яндан (x-ийн их тал) руу хөндлөн татагдана;
// - лаборатори (нэг удаагийн урсгал): коридорын талын таазаас буун, гадна хананы татах шүүгээ (fume hood) руу;
// - хурлын, ажлын, захирлын өрөө (эерэг даралт): таазаас бууж, хаалганы доогуур коридор руу гарна;
// - ариун цэврийн өрөө, гал тогоо (сөрөг даралт): эсрэгээр — хаалганы доогуур орж, таазны гаргах сараалж руу татагдана;
// - сервер өрөө: өөрийн хөргөлтийн (CRAC) хаалттай эргэлт — давхрын сэнснээс үл хамаарна;
// - босоо суваг: дээврийн блокоос оруулах агаар доош, гаргах агаар дээш.
// Дүрслэл — CFD биш; чиглэл нь ердийн зураг төслийн хэв маягийг харуулна.
import type { BuildingConfig } from '@/domain/config/building';
import { spaceTypeOf, type SpaceType } from '@/domain/config/spaceProfiles';
import type { Area, AreaId, DoorOpening, Floor, Rect2D, Vec3 } from '@/domain/types';

/** Урсгалын хэв маяг (тайлбар ба тестэд) */
export type RoutePattern =
  | 'mixing'
  | 'displacement'
  | 'converging'
  | 'crossDraw'
  | 'hood'
  | 'roomOutflow'
  | 'roomInflow'
  | 'recirculation'
  | 'shaftDown'
  | 'shaftUp';

export interface AirflowRoute {
  /** Давхрын локал координатаар, урсгалын чиглэлд (эхнээс → төгсгөл) */
  points: Vec3[];
  pattern: RoutePattern;
  /** Замын бүс (босоо сувагт null) */
  areaId: AreaId | null;
  /** Энэ бүсийн нийт урсгалыг хуваах замын тоо (шугамын нягтад) */
  share: number;
}

/** Өндөр, м (давхрын шалнаас): тааз, ажлын бүс, шал (давхрын өндөр 3.6, таазны доод тал ~3.0) */
const Y = { ceiling: 2.95, work: 1.1, low: 0.5 } as const;
/** Босоо сувгийн хэрчмийн дээд, доод өндөр — давхар бүрийн хэрчим давхраасаа гарахгүй */
const SHAFT_Y = { top: 3.2, bottom: 0.45 } as const;

const PATTERN_BY_SPACE: Record<SpaceType, RoutePattern | null> = {
  office: 'mixing',
  lounge: 'mixing',
  lobby: 'displacement',
  conference: 'converging',
  cafe: 'crossDraw',
  lab: 'hood',
  meeting: 'roomOutflow',
  director: 'roomOutflow',
  workroom: 'roomOutflow',
  restroom: 'roomInflow',
  kitchen: 'roomInflow',
  server: 'recirculation',
  // Агуулах давхрын системд холбогдоогүй (D125) — урсгал харуулахгүй
  storage: null,
};

export const routePatternOf = (space: SpaceType): RoutePattern | null => PATTERN_BY_SPACE[space];

const p = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** Бүсийн коридорын (дотор) ба гадна талын z, ба дотроос гадна руух чиглэл (±1) */
function sides(rect: Rect2D, corridorZ: number) {
  const z0 = rect.z;
  const z1 = rect.z + rect.depth;
  const innerIsLow = Math.abs(z0 - corridorZ) <= Math.abs(z1 - corridorZ);
  const inner = innerIsLow ? z0 : z1;
  const outer = innerIsLow ? z1 : z0;
  return { inner, outer, dir: Math.sign(outer - inner) || 1 };
}

/** Бүсийн коридорын талын нүүрэн дээрх хаалганууд (x дарааллаар) */
function innerDoors(rect: Rect2D, inner: number, doors: readonly DoorOpening[]): DoorOpening[] {
  return doors
    .filter(
      (d) =>
        d.axis === 'x' && Math.abs(d.z - inner) < 0.01 && d.x > rect.x && d.x < rect.x + rect.width,
    )
    .sort((a, b) => a.x - b.x);
}

/** Үндсэн бүсийн хоёр замын x (бүсийн өргөний ~1/4 ба ~3/4) */
const twoXs = (rect: Rect2D) => [rect.x + rect.width * 0.27, rect.x + rect.width * 0.73];

function zoneRoutes(
  pattern: RoutePattern,
  rect: Rect2D,
  corridorZ: number,
  doors: readonly DoorOpening[],
): Vec3[][] {
  const { inner, outer, dir } = sides(rect, corridorZ);
  const at = (t: number) => inner + (outer - inner) * t; // t: 0 коридор тал → 1 гадна тал
  const cx = rect.x + rect.width / 2;
  const zc = at(0.5);
  switch (pattern) {
    case 'mixing': {
      // Хаалга нэг өргөн бол хоёр зам түүн рүү нийлнэ; хоёр хаалгатай бол зам бүр өөрийнхөө хаалга руу
      const exits = innerDoors(rect, inner, doors);
      return twoXs(rect).map((x, i) => {
        const door =
          exits.length >= 2
            ? exits[i === 0 ? 0 : exits.length - 1]!
            : (exits[0] ?? { x, width: 2 });
        const exitX =
          exits.length >= 2 ? door.x : door.x + (i === 0 ? -1 : 1) * Math.min(1.5, door.width / 4);
        return [
          p(x, Y.ceiling, at(0.85)),
          p(x, Y.work, at(0.55)),
          p((x + exitX) / 2, 1.35, at(0.18)),
          p(exitX, 2.8, inner - dir * 0.8),
        ];
      });
    }
    case 'displacement':
      return twoXs(rect).map((x) => [
        p(x, Y.low, at(0.92)),
        p(x, 0.6, at(0.6)),
        p(x + (cx - x) * 0.25, 1.9, at(0.3)),
        p(x + (cx - x) * 0.35, 3.1, at(0.12)),
      ]);
    case 'converging':
      return [rect.x + 1, rect.x + rect.width - 1].map((x) => {
        const toward = Math.sign(cx - x);
        return [
          p(x, Y.low, zc),
          p(x + toward * rect.width * 0.22, 0.55, zc),
          p(cx - toward * 2, 1.6, zc),
          p(cx - toward * 0.4, 3.05, zc),
        ];
      });
    case 'crossDraw':
      return [at(0.3), at(0.7)].map((z) => [
        p(rect.x + 1, Y.ceiling, z),
        p(rect.x + rect.width * 0.3, 2.2, z),
        p(rect.x + rect.width * 0.62, 1.2, z + dir * 0.6),
        p(rect.x + rect.width - 1, 2.6, z),
      ]);
    case 'hood':
      return twoXs(rect).map((x) => [
        p(x, Y.ceiling, at(0.15)),
        p(x, 1.4, at(0.45)),
        p(x, 1.0, at(0.8)),
        p(x, 2.2, at(0.95)),
      ]);
    default:
      return [];
  }
}

/** Өрөөний хаалга (өрөөний ирмэг дээрх `room` хаалга) ба өрөөнөөс гадагш чиглэл */
function roomDoor(rect: Rect2D, doors: readonly DoorOpening[]) {
  for (const d of doors) {
    if (d.kind !== 'room' || d.axis !== 'x') continue;
    if (d.x <= rect.x || d.x >= rect.x + rect.width) continue;
    if (Math.abs(d.z - rect.z) < 0.01) return { x: d.x, z: d.z, out: -1 };
    if (Math.abs(d.z - (rect.z + rect.depth)) < 0.01) return { x: d.x, z: d.z, out: 1 };
  }
  return null;
}

function roomRoutes(pattern: RoutePattern, rect: Rect2D, doors: readonly DoorOpening[]): Vec3[][] {
  const cx = rect.x + rect.width / 2;
  const cz = rect.z + rect.depth / 2;
  const door = roomDoor(rect, doors);
  if (pattern === 'recirculation') {
    // CRAC хаалттай эргэлт: гадна талын хананы хөргөгчөөс шалны доогуур → тавиурын хүйтэн эгнээгээр дээш → таазаар буцна
    const back = Math.abs(rect.z) > Math.abs(rect.z + rect.depth) ? rect.z : rect.z + rect.depth;
    const inward = Math.sign(cz - back) || 1;
    const along = (t: number) => back + inward * rect.depth * t;
    return [
      [
        p(cx + 0.8, 2.5, along(0.1)),
        p(cx + 0.8, 0.5, along(0.22)),
        p(cx, 0.5, along(0.5)),
        p(cx - 0.6, 1.6, along(0.68)),
        p(cx - 0.2, 2.7, along(0.5)),
        p(cx + 0.6, 2.7, along(0.2)),
      ],
    ];
  }
  if (door === null) return [];
  if (pattern === 'roomOutflow') {
    // Эерэг даралт: өрөөний төвийн таазны диффузороос бууж, хаалганы доогуур коридор руу
    return [
      [
        p(cx, Y.ceiling, cz),
        p((cx + door.x) / 2, 1.5, (cz + door.z) / 2),
        p(door.x, 0.7, door.z - door.out * 1.2),
        // Төгсгөл шалнаас дээгүүр — чиглэлийн сумны далавч шалнаас доош гарахгүй
        p(door.x, 0.95, door.z + door.out * 1.0),
      ],
    ];
  }
  if (pattern === 'roomInflow') {
    // Сөрөг даралт: коридор/оффисоос хаалганы доогуур орж, өрөөний гүнд таазны гаргах сараалж руу
    const deep = door.z - door.out * rect.depth * 0.78;
    return [
      [
        p(door.x, 0.5, door.z + door.out * 1.1),
        p(door.x, 0.5, door.z - door.out * 0.5),
        p((door.x + cx) / 2, 1.5, (door.z + deep) / 2),
        p(cx, Y.ceiling, deep),
      ],
    ];
  }
  return [];
}

/** Давхрын бүх урсгалын зам (бүс бүрийн зориулалт, хаалга ба босоо сувгаар) */
export function createFloorRoutes(config: BuildingConfig, floor: Floor): AirflowRoute[] {
  const routes: AirflowRoute[] = [];
  const corridor = floor.interior.corridor;
  const corridorZ = corridor.z + corridor.depth / 2;
  const roomAreaIds = new Set(floor.interior.rooms.map((room) => room.areaId));
  for (const areaId of floor.areaIds) {
    const area: Area | undefined = config.areas[areaId];
    if (area === undefined) continue;
    const pattern = routePatternOf(spaceTypeOf(config, area));
    if (pattern === null) continue;
    const paths = roomAreaIds.has(areaId)
      ? roomRoutes(pattern, area.bounds, floor.interior.doors)
      : zoneRoutes(pattern, area.bounds, corridorZ, floor.interior.doors);
    for (const points of paths) routes.push({ points, pattern, areaId, share: paths.length });
  }
  const { supply, exhaust } = config.building.shafts;
  routes.push(
    {
      points: [p(supply.x, SHAFT_Y.top, supply.z), p(supply.x, SHAFT_Y.bottom, supply.z)],
      pattern: 'shaftDown',
      areaId: null,
      share: 1,
    },
    {
      points: [p(exhaust.x, SHAFT_Y.bottom, exhaust.z), p(exhaust.x, SHAFT_Y.top, exhaust.z)],
      pattern: 'shaftUp',
      areaId: null,
      share: 1,
    },
  );
  return routes;
}
