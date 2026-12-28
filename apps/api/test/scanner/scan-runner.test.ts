import { describe, expect, it } from 'vitest';
import type { GuardedHttpClient } from '../../src/scanner/http/guarded-client';
import { runScan } from '../../src/scanner/scan-runner';

describe('runScan', () => {
  it('fails the scan, instead of hanging or crashing, when a page is nested too deeply', async () => {
    const url = 'https://site.test/';
    let fetches = 0;
    const client = {
      fetch: () => {
        fetches++;
        return Promise.resolve({
          url,
          chain: [url],
          status: 200,
          headers: { 'content-type': 'text/html' },
          body: Buffer.from('<div>'.repeat(100_000)),
        });
      },
    } as unknown as GuardedHttpClient;

    const result = await runScan(url, {
      client,
      runPsi: null,
      linkCheckEnabled: true,
      limits: { scanTimeoutMs: 10_000, pageTimeoutMs: 5_000, pageMaxBytes: 5_000_000 },
    });

    expect(result).toEqual({
      status: 'failed',
      failureCode: 'response_too_large',
      finalUrl: url,
      details: { reason: 'too_complex' },
    });
    // Nothing else is requested from the site afterwards.
    expect(fetches).toBe(1);
  });
});
