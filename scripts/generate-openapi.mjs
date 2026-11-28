import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { buildOpenApiDocument } from '../apps/api/dist/infrastructure/openapi.js';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, '..', 'docs', 'openapi.json');
writeFileSync(target, `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`, 'utf8');
console.log(`Đã sinh OpenAPI 3.1.0 tại ${target}`);
