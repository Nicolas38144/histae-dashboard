import type { FullConfig } from '@playwright/test';
import { createServer } from 'vite';

// Keep Vite in the test runner process so teardown also works on Windows.
export default async function start({ projects }: FullConfig) {
  const port = Number(new URL(projects[0].use.baseURL!).port);
  const server = await createServer({
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  await server.listen();
  return () => server.close();
}
