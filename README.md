# README Check

A small tool that makes open source easier for beginners.

Paste a GitHub project link. README Check fetches the project's README, `CONTRIBUTING` and `LICENSE` files and its issues, then shows what a beginner needs — what's there, what's unclear, what's missing, and what to ask the owners. It also shows similar questions people have already asked in the project.

## What you need

- Node.js 20 or newer. There are no npm packages to install.
- A Gemini API key (free tier works). Get one at <https://aistudio.google.com/app/apikey>.
  Without a key, the app still works using simple word rules.
- Optional: a GitHub token, to raise GitHub's limit for requests without a login.

## Setup

1. Copy `.env.example` to `.env`.
2. Open `.env` and put your key after `GEMINI_API_KEY=`.
   You can also set `GITHUB_TOKEN`, `PORT` (default `3000`) or `GEMINI_MODEL` there.
3. Start the app:

   ```
   npm start
   ```

4. Open <http://localhost:3000> in your browser and paste a GitHub link.

`.env` is ignored by git. The key is read only by the server: it is never sent to the browser, never shown on the page, and never included in API responses.

## How it works

1. The server fetches the project from the GitHub API: repo info, README, `CONTRIBUTING` and `LICENSE` (from the root or `.github/`), and up to 100 issues (pull requests are skipped).
2. If `GEMINI_API_KEY` is set, the files and the list of issues are sent to Gemini (`gemini-3.5-flash-lite`). It returns a very simple plain-words summary (written for a complete beginner) and a Found / Unclear / Missing verdict for each of the 6 sections, with a short quote, a note and (if something is missing) a question to ask the owners.
3. Every quote from the AI is checked against the files we actually fetched. If a quote is not in them, it is not trusted: that section falls back to the word-rule result and is marked as such.
4. If Gemini fails (bad key, timeout, rate limit, bad answer), all sections fall back to the simple word rules and the page says so.
5. For each section that isn't Found, the AI picks up to 3 issues from the fetched issue list that are really about the same thing as that section. If it picks none, the page says "No similar questions found." Picked issue numbers are checked against the real issues list, so it can't make one up. Without a working AI, no similar issues are guessed. Open issues labelled "good first issue" are listed separately.

## What it checks

- **What it does** — a real description near the top of the README (at least 5 words)
- **Install steps** — how to install it, and anything needed first
- **How to run / use it** — how to start or use it; a "Running tests" section does not count
- **How to contribute** — how to send a fix or an idea (README or `CONTRIBUTING` file)
- **Where to get help** — where to ask questions or report a problem
- **License** — which license applies (README or `LICENSE` file)

Each section has one of three states:

- **Found** — the files clearly answer this for a beginner, and we show the quote and which file it came from.
- **Unclear** — something is mentioned, but it's too thin or vague to act on.
- **Missing** — nothing about it is in the files.

For Unclear and Missing sections you get a short reason why it matters and a ready-to-copy question for the owners. If contributing or license info is missing and there is no separate `CONTRIBUTING` or `LICENSE` file in the repo, it reminds you to check the repo files first. Before you ask, the page also reminds you to search the project's issues to make sure someone hasn't already asked the same thing.

The simple word rules look at headings, commands and links first, and only treat bare mentions in normal sentences as Unclear, so "it can help with maths" does not count as a help section. They are a fallback: the AI check is better at reading real READMEs.

## Run the tests

```
npm test
```

The tests cover the `.env` reader, GitHub fetching, the word-rule checker, quote verification, the Gemini call and fallback, AI-picked similar issues (checked against the real issue list), and the combined report.

## Project layout

- `server.js` — small Node HTTP server (no frameworks) that serves `public/` and `POST /api/check`
- `lib/` — env loader, GitHub fetcher, word-rule checker, Gemini client, quote verification, issue helpers, report builder
- `public/` — the web page (`index.html`, `app.js`, `styles.css`)
- `test/` — tests run with `node --test`
