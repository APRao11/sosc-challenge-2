'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkWithRules } = require('../lib/checker');

const IDS = ['about', 'install', 'run', 'contribute', 'help', 'license'];

function docsOf({ readme, contributing, license }) {
  const docs = [];
  if (readme != null) docs.push({ kind: 'readme', name: 'README.md', content: readme });
  if (contributing != null) docs.push({ kind: 'contributing', name: 'CONTRIBUTING.md', content: contributing });
  if (license != null) docs.push({ kind: 'license', name: 'LICENSE', content: license });
  return docs;
}

function statuses(input) {
  const out = {};
  for (const r of checkWithRules(docsOf(input))) out[r.id] = r.status;
  return out;
}

function get(input, id) {
  return checkWithRules(docsOf(input)).find(r => r.id === id);
}

test('returns all six sections in a fixed order', () => {
  const res = checkWithRules(docsOf({ readme: '# X\n' }));
  assert.deepEqual(res.map(r => r.id), IDS);
  for (const r of res) {
    assert.ok(['found', 'unclear', 'missing'].includes(r.status));
    assert.equal(typeof r.quote, 'string');
    assert.equal(typeof r.source, 'string');
    assert.equal(typeof r.note, 'string');
  }
});

test('example README: found / missing with quotes', () => {
  const input = {
    readme: `# TinyCalc
A small calculator app for learning Git.

## Setup
npm install
npm start
`,
  };
  assert.deepEqual(statuses(input), {
    about: 'found', install: 'found', run: 'found', contribute: 'missing', help: 'missing', license: 'missing',
  });
  const about = get(input, 'about');
  assert.equal(about.quote, 'A small calculator app for learning Git.');
  assert.equal(about.source, 'README.md');
  assert.equal(get(input, 'install').quote, '## Setup');
  assert.equal(get(input, 'run').quote, 'npm start');
});

test('complete project with separate CONTRIBUTING and LICENSE files', () => {
  const input = {
    readme: `# Good
A tiny tool that helps you rename files in bulk.

## Installation
pip install rename-tool

## Usage
rename-tool old new

## Getting help
Open an issue if you get stuck.
`,
    contributing: '# Contributing\n\nOpen a pull request with your fix.\n',
    license: 'MIT License\n\nCopyright (c) 2026 Someone\n',
  };
  const res = checkWithRules(docsOf(input));
  for (const r of res) assert.equal(r.status, 'found', r.id);
  const contribute = res.find(r => r.id === 'contribute');
  assert.equal(contribute.source, 'CONTRIBUTING.md');
  assert.equal(contribute.quote, 'Open a pull request with your fix.');
  const license = res.find(r => r.id === 'license');
  assert.equal(license.source, 'LICENSE');
  assert.equal(license.quote, 'MIT License');
});

test('description needs at least 5 words of plain prose', () => {
  assert.equal(get({ readme: '# Foo\nA tool for files.\n' }, 'about').status, 'missing');
  assert.equal(get({ readme: '# Foo\nA tiny tool for files.\n' }, 'about').status, 'found');
  // Title + list only
  assert.equal(get({ readme: '# Foo\n\n## Features\n- add\n- subtract\n' }, 'about').status, 'missing');
  // About heading
  assert.equal(get({ readme: '# X\n## About\nA small tool for files.\n' }, 'about').status, 'found');
  assert.equal(get({ readme: '# X\n## About\nA tool for files.\n' }, 'about').status, 'missing');
  // "What's this?"
  assert.equal(get({ readme: "# X\n## What's this?\nIt is a friendly file renaming helper for teams.\n" }, 'about').status, 'found');
  // Sentence that is really an instruction is not a description
  assert.equal(get({ readme: '# X\n\nJust run npm start in the folder.\n' }, 'about').status, 'missing');
});

test('setext headings, HTML title and YAML front matter', () => {
  assert.equal(get({ readme: 'TinyCalc\n========\nA small calculator app for learning Git.\n' }, 'about').status, 'found');
  assert.equal(get({ readme: '<h1 align="center">TinyCalc</h1>\nA small calculator app for learning Git.\n' }, 'about').status, 'found');
  const oldStyle = `TinyCalc
========

A small calculator app for learning Git.

Usage
-----
Run the app.

Contributing
------------
Send a pull request.
`;
  assert.deepEqual(statuses({ readme: oldStyle }), {
    about: 'found', install: 'missing', run: 'found', contribute: 'found', help: 'missing', license: 'missing',
  });
  const fm = statuses({ readme: '---\ntitle: x\n---\n\n# App\n\nA small app that does useful things for you.\n' });
  assert.equal(fm.about, 'found');
});

test('bracketed badge then description', () => {
  const readme = `# Good
[![Build](badge.svg)](https://example.com)

A tiny tool that helps you rename files in bulk.

## License
MIT
`;
  const res = statuses({ readme });
  assert.equal(res.about, 'found');
  assert.equal(res.license, 'found');
});

test('weak mentions ignore code lines and unrelated "Usage Policy" headings', () => {
  const code = { readme: '# Sketch\n\nA tiny drawing library for creative people.\n\n## Code\n```js\nfunction setup() {\n  createCanvas(400, 400);\n}\n```\n' };
  assert.equal(get(code, 'about').status, 'found');
  assert.equal(get(code, 'install').status, 'missing');

  const policy = { readme: '# X\n\nA friendly tool for teams.\n\n## AI Usage Policy\nPlease do not paste private code. Also this tool can fork processes.\n' };
  assert.equal(get(policy, 'run').status, 'missing');
  assert.equal(get(policy, 'contribute').status, 'missing');

  // A real mention in prose is still "unclear".
  assert.equal(get({ readme: '# X\n\nA friendly tool for teams.\n\nYou can install it after reading the notes.\n' }, 'install').status, 'unclear');
  assert.equal(get({ readme: '# X\n\nA friendly tool for teams.\n\nSee the guide on how to run it.\n' }, 'run').status, 'unclear');
});

test('a tagline blockquote right under the title counts as a description', () => {
  const readme = '<h1 align="center">Chalk</h1>\n\n> Terminal string styling done right\n\n[![Coverage](badge.svg)](https://example.com)\n';
  const about = get({ readme }, 'about');
  assert.equal(about.status, 'found');
  assert.equal(about.quote, 'Terminal string styling done right');
});

test('a project titled "Demo" is a title, not a usage section', () => {
  const input = { readme: '# Demo\n\nA demo project that shows how things work for new people.\n\n## Install\nnpm install\n\n## Usage\nnpm start\n' };
  const res = statuses(input);
  assert.equal(res.about, 'found');
  assert.equal(res.run, 'found');
  assert.equal(get(input, 'run').quote, '## Usage');
});

test('Running tests is not how to run the project', () => {
  const input = { readme: '# LogParser\n\nParses server logs and prints a summary.\n\n## Install\npip install logparser\n\n## Running tests\npytest\n' };
  assert.deepEqual(statuses(input), {
    about: 'found', install: 'found', run: 'missing', contribute: 'missing', help: 'missing', license: 'missing',
  });
  const npmTest = { readme: '# LogParser\n\nParses server logs and prints a summary.\n\n## Install\nnpm install\n\n```bash\nnpm run test\n```\n' };
  assert.equal(get(npmTest, 'run').status, 'missing');
  assert.equal(get({ readme: '# X\n\nA small tool for files.\n\n```bash\nyarn run test\nmake test\n```\n' }, 'run').status, 'missing');
  assert.equal(get({ readme: '# X\n\nA small tool for files.\n\n```bash\nnpm run dev\n```\n' }, 'run').status, 'found');
});

test('commands only: no heading needed', () => {
  const res = statuses({ readme: '# Notes CLI\n\n```bash\ngit clone https://github.com/example/notes.git\ncd notes\nnpm install\nnpm start\n```\n' });
  assert.equal(res.about, 'missing');
  assert.equal(res.install, 'found');
  assert.equal(res.run, 'found');
  assert.equal(res.contribute, 'missing');
});

test('empty headings are unclear, not found', () => {
  const readme = '# X\n\n## Installation\n\n## Usage\nnpm start\n\n## Contributing\n\n## Support\n';
  const res = statuses({ readme });
  assert.equal(res.install, 'unclear');
  assert.equal(res.run, 'found');
  assert.equal(res.contribute, 'unclear');
  assert.equal(res.help, 'unclear');
});

test('help: stray word "help" is only unclear, real pointers are found', () => {
  const stray = { readme: '# Mathy\n\nIt can help with maths for students.\n' };
  assert.equal(get(stray, 'about').status, 'found');
  assert.equal(get(stray, 'help').status, 'unclear');

  assert.equal(get({ readme: '# X\n\nA friendly tool for teams.\n\nOpen an issue if you need help.\n' }, 'help').status, 'found');
  assert.equal(get({ readme: '# X\n\nJoin our Discord for questions.\n' }, 'help').status, 'found');
  assert.equal(get({ readme: '# X\n\nA friendly tool for teams.\n\nQuestions? Open an issue.\n' }, 'help').status, 'found');
  assert.equal(get({ readme: '# X\n\n## Support\nAsk in the forum.\n' }, 'help').status, 'found');
  // "issue" in an unrelated sentence is not found
  assert.equal(get({ readme: '# X\n\nA game engine where the issue of speed matters a lot.\n' }, 'help').status, 'unclear');
});

test('contribute: CONTRIBUTING file counts, stray words are unclear', () => {
  assert.equal(get({ readme: '# CSV Helper\n\nA small library for reading CSV files in Node.\n\n## Credits\nThanks to all contributors.\n' }, 'contribute').status, 'unclear');
  assert.equal(get({ readme: '# X\n\nPull requests are welcome!\n' }, 'contribute').status, 'found');
  assert.equal(get({ readme: '# X\n\nA library for parsing things in Node.\n', contributing: '# Contributing\n' }, 'contribute').status, 'missing');
  assert.equal(get({ readme: '# X\n\nA library for parsing things in Node.\n', contributing: '# Contributing\n\nFork and open a pull request.\n' }, 'contribute').status, 'found');
  assert.equal(get({ contributing: 'Send a patch by email.' }, 'contribute').status, 'found');
});

test('license: LICENSE file, heading, sentence, pointer, weak words', () => {
  assert.equal(get({ license: 'Apache License\nVersion 2.0' }, 'license').status, 'found');
  assert.equal(get({ license: 'Apache License\nVersion 2.0' }, 'license').source, 'LICENSE');
  assert.equal(get({ readme: '# X\n\n## License\nMIT\n' }, 'license').status, 'found');
  assert.equal(get({ readme: '# X\n\n## License\nMIT\n' }, 'license').quote, 'MIT');
  assert.equal(get({ readme: '# X\n\nLicensed under the MIT license.\n' }, 'license').status, 'found');
  assert.equal(get({ readme: '# X\n\nThis is not licensed yet.\n' }, 'license').status, 'unclear');
  const unlicensedHeading = get({ readme: '# X\n\n## License\nThis project is not licensed yet.\n' }, 'license');
  assert.equal(unlicensedHeading.status, 'unclear');
  assert.equal(unlicensedHeading.quote, 'This project is not licensed yet.');
  assert.equal(get({ readme: '# X\n\n## License\nNo license yet.\n' }, 'license').status, 'unclear');
  assert.equal(get({ readme: '# X\n\nSee the LICENSE file.\n' }, 'license').status, 'unclear');
  assert.equal(get({ readme: '# X\n\nSee the LICENSE file.\n', license: 'MIT' }, 'license').status, 'found');
  assert.equal(get({ readme: '# X\n\nA simple tool for teams.\n' }, 'license').status, 'missing');
  const standalone = { readme: '# X\n\nA simple tool for teams.\n\nMIT\n' };
  assert.equal(get(standalone, 'license').status, 'unclear');
});

test('no README at all still uses CONTRIBUTING and LICENSE files', () => {
  const res = statuses({ contributing: 'Open an issue to claim a task.', license: 'MIT License' });
  assert.equal(res.about, 'missing');
  assert.equal(res.install, 'missing');
  assert.equal(res.run, 'missing');
  assert.equal(res.contribute, 'found');
  assert.equal(res.help, 'missing');
  assert.equal(res.license, 'found');
});

test('description is not taken from an installation section', () => {
  const input = { readme: '# X\n\n## Installation\nFirst clone the repo and install the dependencies.\n' };
  assert.equal(get(input, 'about').status, 'missing');
  assert.equal(get(input, 'install').status, 'found');
});

test('works with empty docs', () => {
  const res = checkWithRules([]);
  assert.equal(res.length, 6);
  for (const r of res) assert.equal(r.status, 'missing');
});
