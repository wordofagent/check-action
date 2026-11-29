// The rules that fail a build, as a pure function of a Word of Agent report (the JSON `woa audit` prints and
// GET /api/sites/<site>/reports/<id> returns). Each failure names the rule, what was measured, and the fix.

/** What each crawler is for, as Word of Agent's report says it (evidence.purpose). */
export const PURPOSES = ['search', 'ai-search', 'ai-user', 'ai-training'];
export const RULES = ['crawlers', 'noindex', 'sitemap'];

/**
 * @param {{ checks: { check: string, findings: { id: string, severity: string, title: string, fix?: string, evidence?: any }[] }[] }} report
 * @param {{ rules?: string[], purposes?: string[], serverRefusals?: boolean, sitemapBadMax?: number }} [options]
 * @returns {{ failures: { rule: string, title: string, fix?: string }[], passed: string[] }}
 */
export function evaluate(report, options = {}) {
  const rules = options.rules ?? RULES;
  const purposes = new Set(options.purposes ?? ['search', 'ai-search', 'ai-user']);
  const serverRefusals = options.serverRefusals ?? true;
  const sitemapBadMax = options.sitemapBadMax ?? 10;
  const findings = report.checks.flatMap((c) => c.findings);
  const failures = [];
  const passed = [];
  const fail = (rule, f, title = f.title) => failures.push({ rule, title, ...(f.fix ? { fix: f.fix } : {}) });

  if (rules.includes('crawlers')) {
    const before = failures.length;
    for (const f of findings) {
      const purpose = f.evidence?.purpose;
      if (!purposes.has(purpose)) continue;
      // A fetcher that says it may not follow robots.txt (a person asked for the page): the rule doesn't keep it out.
      if (f.id === 'access.robots.blocked' && !f.evidence?.ignoresRobots) fail('crawlers', f);
      // A refusal measured as rate limiting (HTTP 429) is unconfirmed access, reported as info: not a block.
      else if (serverRefusals && f.id === 'access.http.blocked' && f.severity !== 'info') fail('crawlers', f);
    }
    if (failures.length === before) passed.push(`No ${[...purposes].join(', ')} crawler is kept out`);
  }

  if (rules.includes('noindex')) {
    const noindex = findings.find((f) => f.id === 'access.page.noindex');
    if (noindex) fail('noindex', noindex);
    else passed.push('No page checked says noindex');
  }

  if (rules.includes('sitemap')) {
    const before = failures.length;
    for (const id of ['readability.sitemap.missing', 'readability.sitemap.unreachable']) for (const f of findings.filter((x) => x.id === id)) fail('sitemap', f);
    const bad = findings.find((f) => f.id === 'readability.sitemap.bad-entries');
    const listed = Number(bad?.title.match(/ of (\d+) sitemap URLs/)?.[1]);
    const badCount = bad?.evidence?.entries?.length ?? Number(bad?.title.match(/^(\d+)/)?.[1]);
    if (bad && listed && (badCount / listed) * 100 > sitemapBadMax) fail('sitemap', bad, `${bad.title} (more than ${sitemapBadMax}%)`);
    if (failures.length === before) passed.push('The sitemap is found, loads and lists pages that load');
  }

  return { failures, passed };
}

/** The result as Markdown for the job summary. */
export function summary(site, result, reportUrl) {
  const lines = [`## Word of Agent: ${site}`, ''];
  lines.push(result.failures.length ? `**${result.failures.length} ${result.failures.length === 1 ? 'problem fails' : 'problems fail'} this build.**` : '**Nothing fails this build.**', '');
  if (result.failures.length) {
    lines.push('| Rule | What was measured | Fix |', '| --- | --- | --- |');
    for (const f of result.failures) lines.push(`| ${f.rule} | ${f.title.replace(/\|/g, '\\|')} | ${(f.fix ?? '').replace(/\|/g, '\\|')} |`);
    lines.push('');
  }
  for (const p of result.passed) lines.push(`- ${p}`);
  if (reportUrl) lines.push('', `[The full report](${reportUrl})`);
  return lines.join('\n') + '\n';
}
