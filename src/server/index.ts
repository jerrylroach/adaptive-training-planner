import { fileURLToPath } from 'node:url';
import { localToday, isISODate } from '../core/index.js';
import { createApp } from './app.js';
import { FileStore } from './store.js';

const port = Number(process.env.PORT ?? 3000);
const dataFile = process.env.DATA_FILE ?? 'data/state.json';
const fixedToday = process.env.PLANNER_TODAY;
if (fixedToday !== undefined && !isISODate(fixedToday)) throw new Error('PLANNER_TODAY must be YYYY-MM-DD');

// Running from TypeScript source (tsx) means dev mode; compiled output serves the built UI.
const dev = import.meta.url.endsWith('.ts');
const deps = {
  store: new FileStore(dataFile),
  today: () => fixedToday ?? localToday(),
  ...(dev ? {} : { webRoot: fileURLToPath(new URL('../../web', import.meta.url)) }),
};
const app = createApp(deps);

if (dev) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.listen(port, () => {
  console.log(`Adaptive Training Planner on http://localhost:${port} (${dev ? 'dev' : 'production'})`);
});
