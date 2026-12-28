# Test READMEs

Copy any sample below, paste it into `index.html`, and click **Check README**.
Columns: What it does · Install steps · How to run / use it · How to contribute · Where to get help · License

| # | Sample | Description | Install | Run | Contribute | Help | License |
|---|---|---|---|---|---|---|---|
| 1 | Bare title | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| 2 | Complete | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 3 | Fancy, missing key parts | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (badge) |
| 4 | Commands only | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| 5 | Separate-file hints | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ (LICENSE file tip) |
| 6 | Too-short description | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| 7 | Tests heading trap | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| 8 | Old-style headings | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| 9 | No headings, plain text | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ |
| 10 | Spam words (limitation demo) | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ |

---

## 1. Bare title

Expected: all 6 missing.

```markdown
# WeatherBot
```

## 2. Complete

Expected: all 6 found.

```markdown
# TinyCalc
[![Build](https://img.shields.io/badge/build-passing-green)](https://example.com)

A small calculator app for learning Git.

## Installation
npm install

## Usage
npm start
Add two numbers in the box and press equals.

## Contributing
Pull requests are welcome! See CONTRIBUTING.md for details.

## Getting help
Open an issue or join our Discord.

## License
MIT
```

## 3. Fancy, missing key parts

Expected: only License found (from the badge). No description because the text after the title is a blockquote, not plain prose.

```markdown
# AwesomeUI
![stars](https://img.shields.io/github/stars/x/y)
![license](https://img.shields.io/badge/license-MIT-blue)

> A beautiful component library for building fast web apps.

## Features
- Fast
- Small
- Easy to use

## Screenshots
![demo](demo.png)

## Credits
Made with love by the community.
```

## 4. Commands only

Expected: Install + Run found, everything else missing. No description because the README starts with a code block.

````markdown
# Notes CLI

```bash
git clone https://github.com/example/notes.git
cd notes
npm install
npm start
```
````

## 5. Separate-file hints

Expected: Description, Install, Run, Contribute, Help found. License missing with the "check for a separate LICENSE file" tip. ("contributors" in Credits counts as Contribute.)

````markdown
# CSV Helper

A small library for reading CSV files in Node.

## Setup
npm install csv-helper

## Example
```js
const csv = require('csv-helper');
```

## Support
Questions? Open an issue.

## Credits
Thanks to all contributors.
````

## 6. Too-short description

Expected: only License found. "A tool for files." is 4 words, "Renames files." is 2 words — both under the 5-word minimum.

```markdown
# FastFiles

A tool for files.

## About
Renames files.

## License
MIT
```

## 7. Tests heading trap

Expected: Description + Install found. Run is missing because "Running tests" does not count as how to run the project. The `pytest` line does not count either.

```markdown
# LogParser

Parses server logs and prints a summary.

## Install
pip install logparser

## Running tests
pytest
```

## 8. Old-style headings

Expected: Description, Run, Contribute, Help, License found. Install missing. Tests the `====` and `----` heading styles.

```markdown
TinyCalc
========

A small calculator app for learning Git.

Usage
-----
Run `./tinycalc.py` to start the app.

Contributing
------------
Fork the repo and send a pull request.

Questions
---------
Open an issue.

License
-------
Apache-2.0
```

## 9. No headings, plain text

Expected: Description, Contribute, Help, License found. Install and Run missing.

```markdown
# Pastebin Clone

A simple web app for sharing code snippets.

To contribute, fork this repo and open a pull request.

If you need help, email us or open an issue.

Licensed under the MIT license.
```

## 10. Spam words (limitation demo)

Expected: Description found, but Contribute, Help and License are also marked found because of the words "contribute", "issue" and "licensed" — even though none of them are real info. Shows where simple word matching gets fooled.

```markdown
# Game Engine

A game engine for making games with friends. Chat with other players online. The issue of performance matters to us. This is not licensed yet. Please contribute ideas by messaging us.
```
