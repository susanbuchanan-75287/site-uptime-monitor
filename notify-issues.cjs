const marker = '<!-- site-uptime-monitor -->';
const expected = new Map([
  ['BarkParks', 'https://www.barkparks.dog'],
  ['BindiTails', 'https://binditails.com']
]);

async function updateIssues({ github, owner, repo, report, runUrl }) {
  if (!report.checkedUtc || !Array.isArray(report.sites) || report.sites.length !== expected.size) {
    throw new Error('Monitoring report is incomplete.');
  }
  const seen = new Set();
  for (const site of report.sites) {
    if (expected.get(site.name) !== site.url || typeof site.ok !== 'boolean' || seen.has(site.name)) {
      throw new Error('Monitoring report contains an unexpected or duplicate site.');
    }
    seen.add(site.name);
  }
  const open = await github.paginate(github.rest.issues.listForRepo, { owner, repo, state: 'open', per_page: 100 });
  for (const site of report.sites) {
    const title = `[Uptime] ${site.name} check failed`;
    const issue = open.find(item => item.title === title &&
      item.user?.login === 'github-actions[bot]' && item.body?.includes(marker));
    const body = [
      marker,
      `Website: ${site.url}`,
      `Checked: ${report.checkedUtc}`,
      site.ok ? 'Recovered: HTTP 200 and certificate checks passed.' : `Failure after retries: ${site.error}`,
      `[Workflow details](${runUrl})`,
      '',
      'This checks homepage availability and HTTPS certificates, not application features.'
    ].join('\n\n');
    if (!site.ok && !issue) {
      await github.rest.issues.create({ owner, repo, title, body, assignees: [owner] });
    } else if (issue) {
      await github.rest.issues.update({
        owner, repo, issue_number: issue.number, body, state: site.ok ? 'closed' : 'open'
      });
    }
  }
}

module.exports = { updateIssues };
