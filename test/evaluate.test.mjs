import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluate, summary } from '../evaluate.mjs';

const report = (findings) => ({ checks: [{ check: 'access', findings }] });
const blocked = (bot, purpose) => ({ id: 'access.robots.blocked', severity: purpose === 'ai-training' ? 'warn' : 'fail', title: `robots.txt blocks ${bot}`, fix: `Allow ${bot}.`, evidence: { bot, purpose } });

describe('evaluate', () => {
  it('passes a clean report', () => {
    const r = evaluate(report([{ id: 'access.robots.ok', severity: 'pass', title: 'ok' }]));
    assert.equal(r.failures.length, 0);
    assert.equal(r.passed.length, 3);
  });
  it('fails on a robots.txt block of a search or answer crawler, and leaves training crawlers alone by default', () => {
    const r = evaluate(report([blocked('OAI-SearchBot', 'ai-search'), blocked('GPTBot', 'ai-training')]));
    assert.deepEqual(r.failures.map((f) => f.title), ['robots.txt blocks OAI-SearchBot']);
    assert.equal(evaluate(report([blocked('GPTBot', 'ai-training')]), { purposes: ['ai-training'] }).failures.length, 1);
  });
  it('does not fail on robots.txt rules for fetchers that say they may not follow them', () => {
    const f = { ...blocked('ChatGPT-User', 'ai-user'), severity: 'info', evidence: { bot: 'ChatGPT-User', purpose: 'ai-user', ignoresRobots: true } };
    assert.equal(evaluate(report([f])).failures.length, 0);
  });
  it('fails on a server refusal unless turned off, and never on rate limiting', () => {
    const refused = { id: 'access.http.blocked', severity: 'fail', title: 'Googlebot is refused by the server', evidence: { bot: 'Googlebot', purpose: 'search' } };
    const limited = { ...refused, severity: 'info', title: 'Googlebot was rate-limited' };
    assert.equal(evaluate(report([refused])).failures.length, 1);
    assert.equal(evaluate(report([refused]), { serverRefusals: false }).failures.length, 0);
    assert.equal(evaluate(report([limited])).failures.length, 0);
  });
  it('fails on noindex, and on a missing or broken sitemap', () => {
    const r = evaluate(report([
      { id: 'access.page.noindex', severity: 'fail', title: '1 of 4 tested pages tell search engines not to index them' },
      { id: 'readability.sitemap.missing', severity: 'warn', title: 'No sitemap found' },
    ]));
    assert.deepEqual(r.failures.map((f) => f.rule), ['noindex', 'sitemap']);
  });
  it('fails on bad sitemap entries only above the threshold', () => {
    const bad = (n, of) => ({ id: 'readability.sitemap.bad-entries', severity: 'warn', title: `${n} of ${of} sitemap URLs checked redirect, fail or are noindex`, evidence: { entries: Array.from({ length: n }, (_, i) => ({ url: `https://example.com/${i}` })) } });
    assert.equal(evaluate(report([bad(1, 20)])).failures.length, 0);
    assert.equal(evaluate(report([bad(3, 20)])).failures.length, 1);
    assert.equal(evaluate(report([bad(3, 20)]), { sitemapBadMax: 20 }).failures.length, 0);
  });
  it('runs only the rules asked for', () => {
    const r = evaluate(report([blocked('Bingbot', 'search'), { id: 'readability.sitemap.missing', severity: 'warn', title: 'No sitemap found' }]), { rules: ['sitemap'] });
    assert.deepEqual(r.failures.map((f) => f.rule), ['sitemap']);
  });
  it('writes a summary with a row per failure', () => {
    const md = summary('example.com', evaluate(report([blocked('Bingbot', 'search')])), 'https://app.example/x');
    assert.match(md, /1 problem fails this build/);
    assert.match(md, /\| crawlers \| robots.txt blocks Bingbot \| Allow Bingbot. \|/);
  });
});
