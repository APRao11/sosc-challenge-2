# README Check

A small tool that helps beginners understand a GitHub project's README.

## The problem

You find a GitHub project you want to try. You open its README, but it does not say how to install or run it. Now you are stuck, and you do not even know what to ask the owners.

Many READMEs are written for people who already know the project. A beginner has to guess what is missing, where to look, and what question to ask.

## What this tool does

Paste a GitHub link into README Check. It looks at the project's README, `CONTRIBUTING` file, `LICENSE` file, and issues. Then it shows you, in simple words:

- What the project does.
- How to install it.
- How to run or use it.
- How to contribute.
- Where to get help.
- Which license it uses.

For each part it says **Found**, **Unclear**, or **Missing**. It also shows the exact words from the project files, so you can check the answer yourself.

If something is Unclear or Missing, the tool:

- Explains why it matters.
- Gives you a short question you can copy and ask the owners.
- Shows similar questions people already asked in the project.
- Reminds you to search the issues before asking.
- Lists "good first issues" you could try if you want to help.

So instead of reading everything and guessing, you quickly learn what the project gives you, what is missing, and what to ask next.

## AI feature

Gemini reads the project files, writes the simple summary, and decides Found, Unclear, or Missing for each part. It also picks similar questions from the issues. To turn it on, add an API key (steps 4 to 6 below).

![README Check showing a project checked with AI](screenshot.png)

## How to run it (step by step)

You need a computer with Node.js 20 or newer. The app has no npm packages to install.

### Step 1: Install Node.js

You need Node.js 20 or newer. To check if you have it, type this in a terminal:

```
node -v
```

If you see `v20` or higher, go to Step 2. If not, download the **LTS** version from <https://nodejs.org> and install it.

### Step 2: Download the code

Pick one way:

**With Git:**

```
git clone https://github.com/APRao11/sosc-challenge-2.git
```

**Without Git:**

1. Open this project on GitHub.
2. Click the green **Code** button.
3. Click **Download ZIP**.
4. Unzip the file.

### Step 3: Open the project folder in your terminal

Go into the folder you just downloaded. For example:

```
cd sosc-challenge-2
```

If you downloaded the ZIP, the folder name is `sosc-challenge-2-main`.

If you are not sure where the folder is, open it in File Explorer or Finder, then open a terminal there.

### Step 4: Get a Gemini API key (optional but recommended)

The tool can use Gemini to read the README better and write a very simple summary.

1. Go to <https://aistudio.google.com/app/apikey>.
2. Sign in and create a free API key.
3. Copy the key.

If you skip this step, the app still works with simple word rules.

### Step 5: Create your `.env` file

In the project folder, copy the example file:

**Windows Command Prompt:**

```
copy .env.example .env
```

**Windows PowerShell:**

```
Copy-Item .env.example .env
```

**Mac or Linux:**

```
cp .env.example .env
```

### Step 6: Put your key in `.env`

1. Open the new `.env` file in any text editor (like Notepad or VS Code).
2. Find this line:

   ```
   GEMINI_API_KEY=
   ```

3. Paste your key right after the `=` sign. It should look like:

   ```
   GEMINI_API_KEY=your-key-here
   ```

4. Save the file. Do not commit `.env` to Git. Your key stays on your computer and is never shown on the page.

You can also set `PORT` there if port `3000` is already used.

### Step 7: Start the app

In your terminal, inside the project folder, type:

```
npm start
```

You should see:

```
README Check is running at http://localhost:3000
```

Keep this terminal window open while you use the app.

### Step 8: Open the app in your browser

Go to <http://localhost:3000>.

### Step 9: Check a project

1. Paste a GitHub link, like `https://github.com/chalk/chalk`.
2. Click **Check project**.
3. Wait a few seconds.

You will see:

- The project name and some basic info.
- A short summary in plain words (when AI is on).
- Six cards: what the project does, install steps, how to run it, how to contribute, where to get help, and license.
- For missing or unclear parts: a question to copy, similar questions already asked, and links if the project points to a docs site.
- Good first issues, if the project has any.

Before you ask the owners, check any docs link shown and search the project's issues.

### Step 10: Stop the app

Go back to your terminal and press `Ctrl` + `C`.

## Try it with these links

- <https://github.com/chalk/chalk> — small, well-documented JavaScript library
- <https://github.com/processing/p5.js> — big creative-coding library with lots of docs and issues
- <https://github.com/TheAlgorithms/Python> — huge collection with a separate `CONTRIBUTING.md` and many issues
- <https://github.com/Kylemc1413/MappingExtensions> — small .NET library with release notes and bug reports mixed into its issues
- <https://github.com/vercel/next.js> — large, active project with Good First Issues
- <https://github.com/octocat/Hello-World> — tiny sample repo with almost no README (most parts Missing)

## What it checks

- **What it does** — a real description near the top of the README (at least 5 words)
- **Install steps** — how to install it, and anything needed first
- **How to run / use it** — how to start or use it; a "Running tests" section does not count
- **How to contribute** — how to send a fix or an idea (README or `CONTRIBUTING` file)
- **Where to get help** — where to ask questions or report a problem
- **License** — which license applies (README or `LICENSE` file)

Each part has one of three states:

- **Found** — the files clearly answer this for a beginner, and the page shows the quote and which file it came from.
- **Unclear** — something is mentioned, but it is too thin or vague to act on.
- **Missing** — nothing about it is in the files.

## How it works

1. The server gets the project files and issues from GitHub. GitHub requests stop after 15 seconds so the page does not hang.
2. If `GEMINI_API_KEY` is set, the files, issue titles and the start of each issue are sent to Gemini (`gemini-3.5-flash-lite`). Gemini gives a simple summary and a Found / Unclear / Missing answer for each of the 6 parts.
3. Every quote from the AI is checked against the real files. If a quote is not in the files, it is not trusted, and that part falls back to the simple word rules.
4. If the AI says Install or How to run is Unclear and the files link to a docs or tutorial site, the page shows that link as clickable and tells you to check it before asking. A Missing part is never changed to Unclear.
5. If Gemini is busy (error 503), the app waits 1.5 seconds and tries two more times. If it still fails, the app uses the simple word rules and tells you on the page.
6. For parts that are not Found, the AI picks up to 3 similar issue questions. Most bug reports and update notes are left out. The issue numbers are checked against the real issue list, so the AI cannot make one up. Without a working AI, no similar issues are guessed.

## Known limits

- The AI can be wrong, so check the quote it shows.
- Some bug reports can still show as similar questions.
- Without a GitHub token, you can check about 8 projects an hour. To check more, add a `GITHUB_TOKEN` in `.env`.
- It reads only the 100 most recently updated issues (pull requests are skipped), so it can miss older questions.

## Run the tests

```
npm test
```

The tests cover the `.env` reader, GitHub fetching and timeouts, the word-rule checker, quote checking, the Gemini call and fallback (including 503 retries), docs-site links, similar issues, the combined report, and the local HTTP server.

## Project layout

- `server.js` — small Node HTTP server (no frameworks) that serves `public/` and `POST /api/check`
- `lib/` — env loader, GitHub fetcher, word-rule checker, Gemini client, quote checking, issue helpers, report builder
- `public/` — the web page (`index.html`, `app.js`, `styles.css`)
- `test/` — tests run with `node --test`