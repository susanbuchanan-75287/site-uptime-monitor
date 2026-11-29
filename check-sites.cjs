const fs = require('node:fs');
const https = require('node:https');
const { setTimeout: sleep } = require('node:timers/promises');

const sites = [
  { name: 'BarkParks', url: 'https://www.barkparks.dog' },
  { name: 'BindiTails', url: 'https://binditails.com' }
];
const agent = new https.Agent({ keepAlive: false, maxCachedSessions: 0 });

function certificateExpiry(certificate, now = Date.now()) {
  const expires = Date.parse(certificate.valid_to);
  if (!Number.isFinite(expires)) throw new Error('Cannot determine HTTPS certificate expiration.');
  if (expires - now <= 7 * 24 * 60 * 60 * 1000) {
    throw new Error(`HTTPS certificate expires within seven days: ${new Date(expires).toISOString()}`);
  }
  return new Date(expires).toISOString();
}

function secureUrl(value, base) {
  const url = new URL(value, base);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Only HTTPS URLs without embedded credentials are allowed.');
  }
  return url;
}

function requestOnce(url, { now = Date.now() } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      agent,
      signal: AbortSignal.timeout(30000),
      headers: { 'User-Agent': 'site-uptime-monitor', Accept: 'text/html' }
    }, response => {
      let expires;
      try {
        expires = certificateExpiry(response.socket.getPeerCertificate(), now);
      } catch (error) {
        response.destroy();
        reject(error);
        return;
      }
      response.on('error', reject);
      response.on('aborted', () => reject(new Error('Website response was interrupted.')));
      response.on('end', () => resolve({
        status: response.statusCode,
        location: response.headers.location,
        certificateExpiresUtc: expires
      }));
      response.resume();
    });
    request.on('error', reject);
  });
}

async function probe(initialUrl, request, now) {
  let url = secureUrl(initialUrl);
  const visited = new Set();
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (visited.has(url.href)) throw new Error('Website redirects form a loop.');
    visited.add(url.href);
    const response = await request(url, { now: now() });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      if (!response.location) throw new Error('Website redirect has no destination.');
      url = secureUrl(response.location, url);
      continue;
    }
    if (response.status !== 200) throw new Error(`Expected HTTP 200; received HTTP ${response.status}.`);
    return {
      httpStatus: response.status,
      finalUrl: url.href,
      certificateExpiresUtc: response.certificateExpiresUtc
    };
  }
  throw new Error('Website exceeded five redirects.');
}

async function checkSite(site, { request = requestOnce, now = Date.now, wait = sleep, attempts = 3 } = {}) {
  secureUrl(site.url);
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 3) throw new Error('Invalid retry count.');
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const started = now();
    try {
      const result = await probe(site.url, request, now);
      return { ...site, ok: true, ...result, responseTimeMs: now() - started, attempts: attempt };
    } catch (error) {
      if (attempt === attempts) return { ...site, ok: false, attempts: attempt, error: error.message };
      await wait(10000);
    }
  }
}

async function main() {
  const report = {
    checkedUtc: new Date().toISOString(),
    sites: await Promise.all(sites.map(site => checkSite(site)))
  };
  fs.writeFileSync('report.json', JSON.stringify(report, null, 2));
  const lines = ['## Website availability', '', `Checked: ${report.checkedUtc}`, ''];
  for (const result of report.sites) {
    const message = result.ok
      ? `HTTP ${result.httpStatus}, ${result.responseTimeMs} ms; certificate expires ${result.certificateExpiresUtc}`
      : result.error;
    lines.push(`- **${result.name}: ${result.ok ? 'PASS' : 'FAIL'}** - ${message}`);
    (result.ok ? console.log : console.error)(`${result.name}: ${result.ok ? 'PASS' : 'FAIL'} - ${message}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  if (report.sites.some(result => !result.ok)) process.exitCode = 1;
}

module.exports = { certificateExpiry, checkSite };
if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
