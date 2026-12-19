import { execSync } from 'node:child_process';
import { testEnv } from './test-env';

// Creates (if needed) and migrates the isolated test database once per run.
export default function setup(): void {
  const env = { ...process.env, ...testEnv() };
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' });
}
