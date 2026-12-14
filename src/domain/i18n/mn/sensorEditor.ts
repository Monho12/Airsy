// Мэдрэгчийн editor-ын бичвэр (D109)
export const sensorEditor = {
  /** Самбарыг нээх/хаах товч (aria-expanded) */
  toggleOpen: 'Засварлагч нээх',
  toggleClose: 'Засварлагч хаах',
  intro:
    'Өрөөнд мэдрэгч нэмэх, зөөх, устгах. Өөрчлөлт өгөгдлийн санд хадгалагдаж, симуляци шинэ тохиргоогоор дахин эхэлнэ.',
  tokenLabel: 'Editor-ын түлхүүр',
  tokenHint: 'Серверийн EDITOR_TOKEN. Зөвхөн энэ хөтчийн session-д хадгалагдана.',
  selectRoom: '3D эсвэл давхрын жагсаалтаас өрөө сонгоно уу.',
  roomTitle: (name: string) => `Өрөө: ${name}`,
  missing: 'Байхгүй',
  placedAt: (x: string, z: string) => `x ${x} · z ${z} м`,
  atMarker: 'Өрөөний төвд',
  add: 'Нэмэх',
  move: 'Зөөх',
  remove: 'Устгах',
  cancel: 'Болих',
  confirmRemove: (label: string) => `${label} мэдрэгчийг устгах уу?`,
  placingHint: (label: string) => `${label}: 3D дээр энэ өрөөний шалан дээр дарж байрлуулна уу.`,
  saving: 'Хадгалж байна…',
  saved: 'Хадгаллаа. Тохиргоог дахин ачааллаа.',
  /** Мэдрэгчийн өгөгдлийн дараалал (D112) */
  telemetry: {
    off: 'Өгөгдөл бичих: түлхүүр оруулбал 100 snapshot тутамд нэг шахсан багцыг серверт хадгална.',
    recording: (frames: number, max: number) => `Өгөгдөл бичиж байна: ${frames}/${max}`,
    saved: (count: number) => `хадгалсан ${count} багц`,
    size: (kb: string, rawKb: string) => `сүүлийнх ${kb} KB (шахахаас өмнө ${rawKb} KB)`,
    error: (pending: number) =>
      `Өгөгдөл илгээж чадсангүй. Дараагийн багцтай хамт дахин оролдоно (хүлээж буй ${pending}).`,
  },
  errors: {
    disabled: 'Сервер дээр засварлах эрх идэвхгүй (EDITOR_TOKEN тавиагүй).',
    unauthorized: 'Түлхүүр буруу байна.',
    outside: 'Байрлал өрөөний хүрээнээс гадуур байна.',
    exists: 'Энэ өрөөнд ийм мэдрэгч аль хэдийн бий.',
    notFound: 'Мэдрэгч эсвэл өрөө олдсонгүй (өөр газар өөрчлөгдсөн байж магадгүй).',
    network: 'Сервертэй холбогдож чадсангүй.',
    generic: 'Хадгалж чадсангүй.',
  },
} as const;
