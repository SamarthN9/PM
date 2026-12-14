import base from './playwright.config';

/** Films the guide videos: `npm run guides:record`. Same servers and test database as the browser tests. */
export default { ...base, testDir: './guides', testMatch: 'record.ts', timeout: 120_000, use: { ...base.use, trace: 'off' as const } };
