// `npm run db:seed:generate` — барилгын өгөгдлөөс (buildingData.ts) `seed.sql` үүсгэнэ (D107).
// esbuild-ээр нэг файл болгоод Node-оор ажиллана (package.json-ийн script-ийг үз). api-worker хавтсаас ажиллана.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createBuildingConfig } from '../src/seed/buildingData';
import { buildSeedSql } from '../src/seed/seedSql';

const target = join(process.cwd(), 'seed.sql');
writeFileSync(target, buildSeedSql(createBuildingConfig()));
console.log(`seed.sql бичигдлээ: ${target}`);
