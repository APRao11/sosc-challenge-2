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

## Example links to try

- <https://github.com/chalk/chalk> — small, well-documented JavaScript library (most sections Found)
- <https://github.com/processing/p5.js> — big creative-coding library with lots of docs and issues
- <https://github.com/TheAlgorithms/Python> — huge collection with a separate `CONTRIBUTING.md` and many issues
- <https://github.com/Kylemc1413/MappingExtensions> — small .NET library with release notes and bug reports mixed into its issues
- <https://github.com/vercel/next.js> — large, active project with Good First Issues
- <https://github.com/octocat/Hello-World> — tiny sample repo with almost no README (most sections Missing)

`.env` is ignored by git. The key is read only by the server: it is never sent to the browser, never shown on the page, and never included in API responses.

## How it works

1. The server fetches the project from the GitHub API: repo info, README, `CONTRIBUTING` and `LICENSE` (from the root or `.github/`), and up to 100 issues (pull requests are skipped). GitHub requests time out after 15 seconds so a stalled request doesn't hang the page.
2. If `GEMINI_API_KEY` is set, the files and the list of issues are sent to Gemini (`gemini-3.5-flash-lite`). It returns a very simple plain-words summary (written for a complete beginner) and a Found / Unclear / Missing verdict for each of the 6 sections, with a short quote, a note and (if something is missing) a question to ask the owners.
3. Every quote from the AI is checked against the files we actually fetched. If a quote is not in them, it is not trusted: that section falls back to the word-rule result and is marked as such. If the AI itself marks Install steps or How to run / use it as Unclear and the files link to a docs or tutorial site (like `nextjs.org/docs` or `nextjs.org/learn`), the link is shown and clickable, and the reader is told to check it before asking. A Missing section is never changed to Unclear by this rule, and the same link is not shown twice.
4. If Gemini says it is too busy (error 503), it waits 1.5 seconds and tries two more times (three tries in total). If it still fails (or fails for another reason such as a bad key, timeout or bad answer), all sections fall back to the simple word rules and the page says so (including "Gemini is busy right now" when that was the reason).
5. For each section that isn't Found, the AI picks up to 3 issues from the fetched issue list only when the issue itself asks the same question a beginner reading that section would ask (a bug report, update note or unrelated issue doesn't count). Picked issue numbers are checked against the real issues list, so it can't make one up, and issues with a bug label or bug-report words (like "not working", "fails", "to reproduce" or "reproduces this issue") are removed even if the AI picked them. If it picks none, the page says "No similar questions found." Without a working AI, no similar issues are guessed. Open issues labelled "good first issue" are listed separately.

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

For Unclear and Missing sections you get a short reason why it matters and a ready-to-copy question for the owners. Before you ask, the page also reminds you to search the project's issues to make sure someone hasn't already asked the same thing.

The simple word rules look at headings, commands and links first, and only treat bare mentions in normal sentences as Unclear, so "it can help with maths" does not count as a help section. They are a fallback: the AI check is better at reading real READMEs.

## Run the tests

```
npm test
```

The tests cover the `.env` reader, GitHub fetching and timeouts, the word-rule checker, quote verification, the Gemini call and fallback (including 503 retries), docs-site links, AI-picked similar issues (checked against the real issue list and bug-report filtering), the combined report and the local HTTP server.

## Project layout

- `server.js` — small Node HTTP server (no frameworks) that serves `public/` and `POST /api/check`
- `lib/` — env loader, GitHub fetcher, word-rule checker, Gemini client, quote verification, issue helpers, report builder
- `public/` — the web page (`index.html`, `app.js`, `styles.css`)
- `test/` — tests run with `node --test`
