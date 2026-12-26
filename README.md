# Fake news and bot checker

Paste an article link, a post or a social media profile link. The app looks for warning signs, finds published fact-checks and scores accounts for signs of automation. It uses no AI and costs nothing to run on a free host.

## Put it online

[Deploy on Render](https://render.com/deploy?repo=https://github.com/iulian-redinciuc/news-bot-checker), sign in with GitHub and press the deploy button. No settings are needed. The free plan sleeps after 15 quiet minutes, and the next visit takes about a minute to load.

Other hosts can use the `Dockerfile`.

## Switch on fact-check search (free, recommended)

Without this, the app links to Google's fact-check search instead of showing results itself.

1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. Find **Fact Check Tools API** and press **Enable**.
3. Under **Credentials**, create an **API key**, and restrict it to the Fact Check Tools API.
4. In Render, open the app's **Environment** page and add `GOOGLE_FACTCHECK_KEY` with that key. Never put the key in the code.

To make visitors enter a password, add `ACCESS_PASSWORD` there too.

## Run it on your computer

Install [Node.js](https://nodejs.org) 22.9 or newer, then run `npm install` and `npm start`, and open http://127.0.0.1:3000. Settings go in a file called `.env` (see `.env.example`). `npm test` runs the tests.

## What it checks

- **Articles and posts:** published fact-checks of similar claims, imitation web addresses, known satire sites, missing author, date or sources, old stories, and pressure wording (English only).
- **Accounts:** posting volume and timing, repeated text, follow pattern and profile details. Bluesky and Mastodon are read directly. For X, Instagram, Facebook, TikTok and others, copy the numbers in by hand.
- **Many posts:** a CSV or JSON file, to find accounts posting the same text.

## Limits

- It cannot decide whether a new claim is true. It finds what fact-checkers have already published, and most claims are never reviewed.
- Warning signs and bot scores are rules of thumb that have not been measured against labelled data. They are a reason to look closer, not proof.
- `npm audit` reports a slow-parsing issue in the HTML parser with no fix released yet. Each page is therefore parsed in a separate thread with time and memory limits.
