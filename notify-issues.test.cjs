const test = require('node:test');
const assert = require('node:assert/strict');
const { updateIssues } = require('./notify-issues.cjs');

function setup(open = []) {
  const created = [], updated = [];
  return {
    created, updated,
    github: {
      paginate: async () => open,
      rest: { issues: {
        listForRepo: () => {},
        create: async value => created.push(value),
        update: async value => updated.push(value)
      } }
    }
  };
}
const bark = { name: 'BarkParks', url: 'https://www.barkparks.dog' };
const bindi = { name: 'BindiTails', url: 'https://binditails.com' };
const report = sites => ({ checkedUtc: '2026-11-29T19:30:00Z', sites });
const options = state => ({
  github: state.github, owner: 'test-owner', repo: 'test-monitor', runUrl: 'https://example.com/run'
});

test('creates an assigned failure issue but none for a healthy site', async () => {
  const state = setup();
  await updateIssues({
    ...options(state), report: report([{ ...bark, ok: false, error: 'HTTP 503' }, { ...bindi, ok: true }])
  });
  assert.equal(state.created.length, 1);
  assert.deepEqual(state.created[0].assignees, ['test-owner']);
  assert.match(state.created[0].body, /HTTP 503/);
});

test('updates an existing bot issue and closes it after recovery', async () => {
  const existing = {
    number: 7, title: '[Uptime] BarkParks check failed',
    user: { login: 'github-actions[bot]' }, body: '<!-- site-uptime-monitor -->'
  };
  const state = setup([existing]);
  await updateIssues({
    ...options(state), report: report([{ ...bark, ok: false, error: 'HTTP 503' }, { ...bindi, ok: true }])
  });
  assert.equal(state.created.length, 0);
  assert.equal(state.updated[0].state, 'open');
  await updateIssues({
    ...options(state), report: report([{ ...bark, ok: true }, { ...bindi, ok: true }])
  });
  assert.equal(state.updated[1].state, 'closed');
});

test('does not modify a similarly named human issue', async () => {
  const state = setup([{
    number: 8, title: '[Uptime] BarkParks check failed',
    user: { login: 'someone' }, body: '<!-- site-uptime-monitor -->'
  }]);
  await updateIssues({
    ...options(state), report: report([{ ...bark, ok: true }, { ...bindi, ok: true }])
  });
  assert.equal(state.updated.length, 0);
});
