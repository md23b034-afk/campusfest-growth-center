// Server side only: loads the original dataset JSON once per function instance.
import fs from 'node:fs';
import path from 'node:path';
import { buildDb } from './engine.js';

let cached = null;
export function getDb() {
  if (!cached) {
    const file = path.join(process.cwd(), 'public', 'attendee.json');
    cached = buildDb(JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  return cached;
}
