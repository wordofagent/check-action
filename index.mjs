// Word of Agent check for GitHub Actions: runs crawler access and readability on your site through the Word of Agent
// API with your own API token, then fails the build on the rules you choose (evaluate.mjs). No dependencies.
import { appendFileSync } from 'node:fs';
import { evaluate, PURPOSES, RULES, summary } from './evaluate.mjs';

const input = (name, fallback = '') => (process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] ?? '').trim() || fallback;
const list = (value) => value.split(/[\s,]+/).filter(Boolean);
const output = (name, value) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
const error = (message) => {
  console.log(`::error::${message.replace(/\n/g, '%0A')}`);
  process.exitCode = 1;
};

async function main() {
  const site = input('site');
  const token = input('token');
  const api = input('api-url', 'https://app.wordofagent.app').replace(/\/$/, '');
  if (!site) return error('Set the site input, for example site: example.com.');
  if (!token) return error('Set the token input to a Word of Agent API token, kept as a repository secret (Settings › For developers in Word of Agent).');
  console.log(`::add-mask::${token}`);
  const rules = list(input('fail-on', RULES.join(',')));
  const purposes = list(input('crawler-purposes', 'search,ai-search,ai-user'));
  for (const r of rules) if (!RULES.includes(r)) return error(`Unknown rule in fail-on: ${r}. Use ${RULES.join(', ')}.`);
  for (const p of purposes) if (!PURPOSES.includes(p)) return error(`Unknown crawler purpose: ${p}. Use ${PURPOSES.join(', ')}.`);
  const timeout = Number(input('timeout-minutes', '10')) * 60_000;
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'wordofagent-action' };
  const call = async (path, init = {}) => {
    const res = await fetch(`${api}${path}`, { ...init, headers });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 202) throw new Error(body.error ?? `${path} answered HTTP ${res.status}`);
    return body;
  };

  let job = await call('/api/audits?wait=1', { method: 'POST', body: JSON.stringify({ site, only: ['access', 'readability'] }) });
  const started = Date.now();
  while (job.status !== 'done' && job.status !== 'failed') {
    if (Date.now() - started > timeout) return error(`The check of ${site} did not finish within ${timeout / 60_000} minutes.`);
    await new Promise((r) => setTimeout(r, 5000));
    job = await call(`/api/audits/${encodeURIComponent(job.id)}`);
  }
  if (job.status === 'failed') return error(`The check of ${site} failed: ${job.error ?? 'no reason given'}`);
  const { report } = await call(`/api/sites/${encodeURIComponent(job.site)}/reports/${encodeURIComponent(job.reportId)}`);
  const result = evaluate(report, { rules, purposes, serverRefusals: input('server-refusals', 'true') !== 'false', sitemapBadMax: Number(input('sitemap-bad-entries-max', '10')) });
  const reportUrl = `${api}/sites/${encodeURIComponent(job.site)}/site?tab=check`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(job.site, result, reportUrl));
  output('failures', result.failures.length);
  output('report-url', reportUrl);
  for (const p of result.passed) console.log(`ok: ${p}`);
  for (const f of result.failures) console.log(`::error title=${f.rule}::${f.title}${f.fix ? ` Fix: ${f.fix}` : ''}`);
  if (result.failures.length) process.exitCode = 1;
}

main().catch((e) => error(String(e?.message ?? e)));
