import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitAndPush } from './lib/deploy-schemas.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../alanranger-schema');
const file = 'free-online-photography-course_landing_schema.json';

const result = commitAndPush({
  repo,
  files: [file],
  message: 'Add Monthly membership offer to free-online course landing schema (pricing API source)',
  expectExact: true,
  push: true
});
console.log(JSON.stringify(result, null, 2));