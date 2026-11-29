const test = require('node:test');
const assert = require('node:assert/strict');
const { certificateExpiry, checkSite } = require('./check-sites.cjs');
const site = { name: 'Test', url: 'https://example.com' };
const success = { status: 200, certificateExpiresUtc: '2027-04-09T23:59:59.000Z' };

test('follows an HTTPS redirect and checks the final response', async () => {
  const urls = [];
  const result = await checkSite(site, {
    request: async url => {
      urls.push(url.href);
      return urls.length === 1 ? { status: 301, location: '/home' } : success;
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.finalUrl, 'https://example.com/home');
  assert.equal(result.certificateExpiresUtc, success.certificateExpiresUtc);
});

test('retries transient failures and surfaces persistent failures', async () => {
  let calls = 0;
  const recovered = await checkSite(site, {
    request: async () => (++calls === 3 ? success : { status: 503 }),
    wait: async () => {}
  });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.attempts, 3);
  const failed = await checkSite(site, { request: async () => ({ status: 503 }), wait: async () => {} });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /HTTP 503/);
});

test('rejects insecure redirects and redirect loops', async () => {
  const insecure = await checkSite(site, {
    attempts: 1, request: async () => ({ status: 302, location: 'http://example.com' })
  });
  assert.equal(insecure.ok, false);
  assert.match(insecure.error, /Only HTTPS/);
  const loop = await checkSite(site, {
    attempts: 1, request: async () => ({ status: 302, location: site.url })
  });
  assert.equal(loop.ok, false);
  assert.match(loop.error, /loop/);
});

test('rejects unavailable or near-expiration certificate dates', () => {
  const now = Date.parse('2026-11-29T00:00:00Z');
  assert.throws(() => certificateExpiry({}, now), /Cannot determine/);
  assert.throws(() => certificateExpiry({ valid_to: 'Dec 5 00:00:00 2026 GMT' }, now), /within seven days/);
  assert.equal(certificateExpiry({ valid_to: 'Apr 9 23:59:59 2027 GMT' }, now), success.certificateExpiresUtc);
});
