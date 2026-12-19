import { testEnv } from './test-env';

// Runs before each test file's imports, so src/config/env.ts sees test values.
Object.assign(process.env, testEnv());
