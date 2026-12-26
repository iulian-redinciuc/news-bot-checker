# Fake news and bot checker: server version

Paste an article link, a post, a screenshot or a profile link. The server opens the link, and Claude checks the claims against independent sources.

## Run it on your computer

1. Install [Node.js](https://nodejs.org) 22.9 or newer.
2. In this folder, run `npm install`.
3. Copy `.env.example` to `.env` and put your Claude API key after `ANTHROPIC_API_KEY=`. Developers can sign in instead with `ant auth login` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)).
4. Run `npm start` and open http://127.0.0.1:3000

`npm test` runs the tests. They need no key and make no outside calls.

## Put it online with Render

1. Put this folder in a GitHub repository.
2. Sign up at [render.com](https://render.com) with GitHub.
3. Choose **New**, then **Blueprint**, and pick the repository. Render reads `render.yaml`.
4. Render asks for two values. Type them there, never in the code:
   - `ANTHROPIC_API_KEY`: your Claude API key
   - `ACCESS_PASSWORD`: 12 characters or more. Visitors enter it with any username.
5. Deploy, then open the `onrender.com` address it shows.

The free plan sleeps after 15 quiet minutes, and the next visit takes about a minute to load. Each sleep also restarts the `DAILY_LIMIT` count, so set a spending limit in the Claude Console too. To avoid sleeping, change `plan: free` to `plan: starter` (paid).

Other hosts can use the `Dockerfile`. Set the same two values there and use HTTPS. The health check address is `/healthz`.

## What it can open

| Link | How it is read |
|---|---|
| News articles and most web pages | Opened directly. If a paywall or block stops that, Claude searches for the page. |
| Bluesky and Mastodon profiles and posts | Read directly from their public data, with recent posts |
| X, Instagram, Facebook, TikTok, Threads, YouTube, Reddit, Telegram, LinkedIn | Web search only, which often finds little. Use a screenshot. |

## Good to know

- Each fact-check, search lookup and screenshot uses Claude and web searches, billed to your key. Direct profile lookups, wording cues and bulk scans are free.
- The model is Claude Opus 5.6, which needs 30-day data retention on your Claude account. Set `CLAUDE_MODEL` to use another.
- The server stores nothing. What people submit goes to Claude, and search terms go to search providers.
- Bot scores add up hand-set points that have not been measured against known bots. They are a reason to look closer, not proof.
- `npm audit` reports a slow-parsing issue in the HTML parser with no fix released yet. Each page is therefore parsed in a separate thread with time and memory limits.
