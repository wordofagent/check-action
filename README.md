# Word of Agent check

A GitHub Action that fails the build when a change keeps search engines or AI assistants out of your site.

It asks [Word of Agent](https://wordofagent.app) to check your live site, the way the crawlers see it, and fails on:

- **crawlers**: robots.txt, or your server (a firewall or bot blocker), keeps out a search engine or an AI assistant's
  crawler, of the 26 Word of Agent tests: Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot, PerplexityBot and the
  rest. Crawlers that collect pages for AI training (GPTBot, ClaudeBot, Google-Extended and others) are left out by
  default: blocking them is a fair choice. Fetchers that say they may not follow robots.txt (ChatGPT-User and others
  that fetch a page because a person asked) fail only when your server refuses them.
- **noindex**: a page checked tells search engines not to index it.
- **sitemap**: the sitemap is missing or doesn't load, or more than 10% of the URLs checked redirect, fail or say noindex.

Each failure says what was measured and how to fix it, in the log and in the job summary.

## Use it

1. Add your site to a free [Word of Agent account](https://app.wordofagent.app/sign-up).
2. Create an API token under Settings › For developers, and save it as a repository secret named `WOA_TOKEN`.
3. Add a workflow. It checks the live site, so run it after a deploy, or on a schedule:

```yaml
name: Word of Agent
on:
  workflow_run:
    workflows: [deploy]
    types: [completed]
  schedule:
    - cron: '0 6 * * 1'
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: wordofagent/check-action@v1
        with:
          site: example.com
          token: ${{ secrets.WOA_TOKEN }}
```

## Inputs

| Input | Default | What it does |
| --- | --- | --- |
| `site` | (required) | The site to check, in your Word of Agent account. |
| `token` | (required) | A Word of Agent API token, from a secret. |
| `fail-on` | `crawlers,noindex,sitemap` | The rules that fail the build. |
| `crawler-purposes` | `search,ai-search,ai-user` | Which crawlers count: `search`, `ai-search`, `ai-user`, `ai-training`. |
| `server-refusals` | `true` | Also fail when the server refuses a crawler that robots.txt lets in. |
| `sitemap-bad-entries-max` | `10` | The share of bad sitemap URLs, in percent, above which the sitemap rule fails. |
| `timeout-minutes` | `10` | How long to wait for the check. |

Outputs: `failures` (how many) and `report-url` (the full result in Word of Agent).

## What it measures, and what it doesn't

It checks your home page and a few pages from your sitemap: robots.txt for 26 crawlers, a request to your server
under each crawler's name, the robots meta tag and header, and the sitemap. Each run counts as an audit in your
account, so run it after deploys or on a schedule rather than on every push. Requests come from Word of Agent's
server, not from the crawlers' own networks, so a CDN that checks crawlers by IP can treat the real crawler
differently; the fix for each failure says how to confirm it.

The full audit in Word of Agent adds search engines' own data, rich results, links, speed, listings, reviews and
what AI assistants say about you.

## Licence

MIT
