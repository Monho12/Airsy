// Барилга сонгох ба шинээр үүсгэх (D136)
export const buildingPicker = {
  /** Header-ийн товчны тайлбар (дэлгэц уншигчид) */
  open: (name: string) => `Барилга: ${name}. Солих эсвэл шинээр үүсгэх`,
  title: 'Барилга',
  listLabel: 'Барилгууд',
  floors: (count: number) => `${count} давхар`,
  current: 'Нээлттэй',
  switchTo: 'Нээх',
  loading: 'Барилгын жагсаалтыг ачаалж байна…',
  loadError: 'Барилгын жагсаалтыг ачаалж чадсангүй.',
  retry: 'Дахин оролдох',
  createTitle: 'Шинэ барилга',
  nameLabel: 'Нэр',
  namePlaceholder: 'Жишээ нь: Төв оффис',
  floorCountLabel: 'Давхрын тоо',
  floorCountHint: (min: number, max: number) =>
    `${min}–${max}. Өрөө, мэдрэгч, сэнс автоматаар. Үзүүлэх сценари 12 давхарт тохирсон.`,
  tokenLabel: 'Түлхүүр',
  tokenHint: 'Серверийн EDITOR_TOKEN. Зөвхөн энэ хөтчийн session-д хадгалагдана.',
  create: 'Үүсгээд нээх',
  creating: 'Үүсгэж байна…',
  close: 'Хаах',
  errors: {
    invalid: (max: number) => `Нэр 1–${max} тэмдэгт, давхрын тоо зөв хязгаарт байх ёстой.`,
    disabled: 'Сервер дээр засварлах эрх идэвхгүй (EDITOR_TOKEN тавиагүй).',
    unauthorized: 'Түлхүүр буруу байна.',
    network: 'Сервертэй холбогдож чадсангүй.',
    generic: 'Барилга үүсгэж чадсангүй.',
  },
} as const;
