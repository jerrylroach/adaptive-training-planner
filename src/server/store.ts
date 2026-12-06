import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AppState, Store } from './app.js';

/** Single-user JSON file store. Writes are atomic (temp file + rename). */
export class FileStore implements Store {
  constructor(private readonly path: string) {}

  load(): AppState | undefined {
    if (!existsSync(this.path)) return undefined;
    try {
      return JSON.parse(readFileSync(this.path, 'utf8')) as AppState;
    } catch {
      return undefined; // corrupt file: start fresh rather than crash
    }
  }

  save(state: AppState): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(state, null, 2));
    renameSync(tmp, this.path);
  }
}
