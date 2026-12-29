(function () {
  'use strict';

  var STATUS = {
    found: { label: 'Found', icon: '✓', badge: 'ok', card: 'found' },
    unclear: { label: 'Unclear', icon: '?', badge: 'warn', card: 'unclear' },
    missing: { label: 'Missing', icon: '!', badge: 'miss', card: 'missing' },
  };

  /* ---------- small helpers ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // Only plain github.com links from the server are turned into GitHub links.
  function safeGitHubUrl(url) {
    if (typeof url !== 'string' || !url) return '';
    try {
      var u = new URL(url);
      if (u.protocol !== 'https:') return '';
      if (u.hostname.toLowerCase() !== 'github.com') return '';
      return u.href;
    } catch (err) {
      return '';
    }
  }

  // Any https link is allowed for docs links shown to the user.
  function safeHttpsUrl(url) {
    if (typeof url !== 'string' || !url) return '';
    try {
      var u = new URL(url);
      if (u.protocol !== 'https:') return '';
      return u.href;
    } catch (err) {
      return '';
    }
  }

  // Adds text to a node, turning https links inside it into clickable links.
  function appendTextWithLinks(parent, text) {
    var s = String(text || '');
    var re = /https:\/\/[^\s<>"']+/g;
    var last = 0;
    var m;
    while ((m = re.exec(s))) {
      var raw = m[0].replace(/[),.;:!?]+$/, '');
      var start = m.index;
      if (start > last) parent.appendChild(document.createTextNode(s.slice(last, start)));
      var href = safeHttpsUrl(raw);
      if (href) {
        var a = el('a', '', raw);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        parent.appendChild(a);
      } else {
        parent.appendChild(document.createTextNode(raw));
      }
      if (raw.length < m[0].length) parent.appendChild(document.createTextNode(m[0].slice(raw.length)));
      last = start + m[0].length;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    } catch (err) {
      return d.toISOString().slice(0, 10);
    }
  }

  function plural(n, one, many) {
    return n === 1 ? one : many;
  }

  /* ---------- clipboard ---------- */

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
    if (!ok) throw new Error('Copy failed');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () {
        legacyCopy(text);
      });
    }
    try {
      legacyCopy(text);
      return Promise.resolve();
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /* ---------- rendering ---------- */

  function makeCopyButton(question) {
    var btn = el('button', 'btn copy', 'Copy question');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Copy the question for the owners');
    btn.addEventListener('click', function () {
      copyText(question).then(function () {
        if (btn._timer) clearTimeout(btn._timer);
        btn.textContent = 'Copied!';
        btn.classList.add('copied');
        btn._timer = setTimeout(function () {
          btn.textContent = 'Copy question';
          btn.classList.remove('copied');
        }, 1800);
      }).catch(function () {
        btn.textContent = 'Copy failed — select the text above';
        setTimeout(function () { btn.textContent = 'Copy question'; }, 2600);
      });
    });
    return btn;
  }

  function renderRepo(repo) {
    var card = el('div', 'repo-card');
    var title = el('p', 'repo-title');
    var url = safeGitHubUrl(repo.url);
    var nameEl = url ? el('a', '', repo.fullName || (repo.owner + '/' + repo.name)) : el('span', '', repo.fullName || '');
    if (url) {
      nameEl.href = url;
      nameEl.target = '_blank';
      nameEl.rel = 'noopener noreferrer';
    }
    title.appendChild(nameEl);
    if (repo.archived) title.appendChild(el('span', 'badge warn', 'Archived'));
    card.appendChild(title);

    if (repo.description) card.appendChild(el('p', 'repo-desc', repo.description));

    var meta = el('ul', 'repo-meta');
    meta.appendChild(el('li', '', repo.stars + ' ' + plural(repo.stars, 'star', 'stars')));
    if (repo.language) meta.appendChild(el('li', '', repo.language));
    var updated = formatDate(repo.pushedAt);
    if (updated) meta.appendChild(el('li', '', 'Last updated ' + updated));
    meta.appendChild(el('li', '', repo.openIssues + ' open ' + plural(repo.openIssues, 'issue', 'issues')));
    card.appendChild(meta);
    return card;
  }

  function renderOverview(report) {
    var wrap = el('div', 'overview');
    var counts = report.counts || { found: 0, unclear: 0, missing: 0 };
    var total = report.sections ? report.sections.length : 0;
    var notFound = total - counts.found;

    // How this was checked.
    var modeLine = el('p', 'mode-line');
    if (report.mode === 'ai') {
      modeLine.appendChild(el('span', 'mode-pill', 'Checked with AI'));
      if (report.model) modeLine.appendChild(el('span', '', 'Model: ' + report.model));
    } else {
      modeLine.appendChild(el('span', 'mode-pill rules', 'Checked with simple word rules'));
    }
    wrap.appendChild(modeLine);

    if (report.aiMessage) wrap.appendChild(el('p', 'notice', report.aiMessage));

    var rejected = (report.sections || []).filter(function (s) { return s.aiQuoteRejected; }).length;
    if (rejected > 0) {
      wrap.appendChild(el('p', 'notice',
        "The AI showed a quote for " + rejected + ' ' + plural(rejected, 'section', 'sections') +
        " that wasn't in the project's files, so " + (rejected === 1 ? 'that section was' : 'those sections were') +
        ' checked with simple word rules instead.'));
    }

    // Plain-words summary from the AI (when available).
    if (report.summary) {
      var plain = el('div', 'plain-words');
      plain.appendChild(el('h2', '', 'In plain words'));
      plain.appendChild(el('p', '', report.summary));
      wrap.appendChild(plain);
    }

    var summary = el('div', 'summary');
    var top = el('div', 'summary-top');
    var headline;
    if (counts.found === total && total > 0) {
      headline = 'All ' + total + ' sections are clearly covered. Nice!';
    } else {
      headline = counts.found + ' of ' + total + ' sections found, ' +
        counts.unclear + ' unclear, ' + counts.missing + ' missing.';
    }
    top.appendChild(el('p', 'summary-text', headline));

    var chips = el('ul', 'counts');
    chips.appendChild(el('li', 'count ok', counts.found + ' Found'));
    chips.appendChild(el('li', 'count warn', counts.unclear + ' Unclear'));
    chips.appendChild(el('li', 'count miss', counts.missing + ' Missing'));
    top.appendChild(chips);
    summary.appendChild(top);

    if (notFound > 0) {
      var tip = el('p', 'tip');
      var repoUrl = report.repo ? safeGitHubUrl(report.repo.url) : '';
      tip.appendChild(el('strong', '', 'Before you ask: '));
      tip.appendChild(document.createTextNode(
        "search the project's issues to make sure someone hasn't already asked the same thing."
      ));
      if (repoUrl) {
        tip.appendChild(document.createTextNode(' '));
        var link = el('a', '', 'Search issues on GitHub');
        link.href = repoUrl + '/issues';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        tip.appendChild(link);
      }
      summary.appendChild(tip);
    }
    wrap.appendChild(summary);

    // Good first issues, if the project labels any.
    var gfi = Array.isArray(report.goodFirstIssues) ? report.goodFirstIssues : [];
    if (gfi.length) {
      var box = el('div', 'gfi');
      box.appendChild(el('h2', '', 'Good first issues to try'));
      var list = el('ul', '');
      gfi.forEach(function (issue) {
        var li = el('li', '');
        var url = safeGitHubUrl(issue.url);
        if (url) {
          var a = el('a', '', '#' + issue.number + ' ' + (issue.title || ''));
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          li.appendChild(a);
        } else {
          li.appendChild(document.createTextNode('#' + issue.number + ' ' + (issue.title || '')));
        }
        var bits = [];
        bits.push(issue.state === 'open' ? 'open' : 'closed');
        bits.push(issue.comments + ' ' + plural(issue.comments, 'comment', 'comments'));
        li.appendChild(el('span', 'issue-meta', bits.join(' · ')));
        list.appendChild(li);
      });
      box.appendChild(list);
      wrap.appendChild(box);
    }

    return wrap;
  }

  function renderQuote(section) {
    var q = el('blockquote', 'quote');
    var p = el('p', '');
    p.appendChild(document.createTextNode('“'));
    appendTextWithLinks(p, section.quote);
    p.appendChild(document.createTextNode('”'));
    q.appendChild(p);
    var from = section.source ? 'From ' + section.source : 'From the project files';
    q.appendChild(el('cite', '', from));
    return q;
  }

  function renderSimilar(section) {
    var box = el('div', 'similar');
    box.appendChild(el('p', 'similar-label', 'Similar questions already asked'));
    if (!section.similarChecked) {
      box.appendChild(el('p', 'similar-empty', 'Similar questions are checked only when the AI check runs.'));
      return box;
    }
    var similar = Array.isArray(section.similar) ? section.similar : [];
    if (!similar.length) {
      box.appendChild(el('p', 'similar-empty', 'No similar questions found.'));
      return box;
    }
    var list = el('ul', '');
    similar.forEach(function (issue) {
      var li = el('li', '');
      var url = safeGitHubUrl(issue.url);
      if (url) {
        var a = el('a', '', '#' + issue.number + ' ' + (issue.title || ''));
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        li.appendChild(a);
      } else {
        li.appendChild(document.createTextNode('#' + issue.number + ' ' + (issue.title || '')));
      }
      var bits = [issue.state === 'open' ? 'open' : 'closed',
        issue.comments + ' ' + plural(issue.comments, 'comment', 'comments')];
      li.appendChild(el('span', 'issue-meta', bits.join(' · ')));
      list.appendChild(li);
    });
    box.appendChild(list);
    return box;
  }

  function renderCard(section) {
    var info = STATUS[section.status] || STATUS.missing;
    var card = el('li', 'card ' + info.card);

    var head = el('div', 'card-head');
    var icon = el('span', 'icon', info.icon);
    icon.setAttribute('aria-hidden', 'true');
    head.appendChild(icon);
    head.appendChild(el('h3', '', section.title));
    head.appendChild(el('span', 'badge ' + info.badge, info.label));
    card.appendChild(head);

    if (section.aiQuoteRejected) {
      card.appendChild(el('p', 'rejected',
        "The AI's suggested quote wasn't found in the project files, so this section uses the simple word-rule check."));
    }

    if (section.status !== 'found') {
      if (section.why) {
        var why = el('p', 'why');
        why.appendChild(el('strong', '', 'Why it matters: '));
        why.appendChild(document.createTextNode(section.why));
        card.appendChild(why);
      }
    }

    if (section.status === 'found' && section.note) {
      card.appendChild(el('p', 'why', section.note));
    }

    if (section.quote) card.appendChild(renderQuote(section));

    if (section.status !== 'found' && section.note) {
      var note = el('p', 'note');
      note.appendChild(el('strong', '', section.status === 'unclear' ? "What's unclear: " : "What's missing: "));
      appendTextWithLinks(note, section.note);
      card.appendChild(note);
    }

    var docLinks = Array.isArray(section.docLinks) ? section.docLinks : [];
    if (section.status !== 'found' && docLinks.length) {
      var docsBox = el('div', 'doc-links');
      docsBox.appendChild(el('p', 'doc-links-label',
        'Docs link' + (docLinks.length === 1 ? '' : 's') + ' found in the files:'));
      var docList = el('ul', '');
      docLinks.forEach(function (link) {
        var url = safeHttpsUrl(link);
        if (!url) return;
        var li = el('li', '');
        var a = el('a', '', link);
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        li.appendChild(a);
        docList.appendChild(li);
      });
      if (docList.children.length) {
        docsBox.appendChild(docList);
        docsBox.appendChild(el('p', 'doc-links-tip', 'Check this before you ask the owners.'));
        card.appendChild(docsBox);
      }
    }

    if (section.status !== 'found') {
      var ask = el('div', 'ask');
      ask.appendChild(el('p', 'ask-label', 'Ask the owners'));
      ask.appendChild(el('p', 'question', section.question));
      ask.appendChild(makeCopyButton(section.question));
      card.appendChild(ask);

      card.appendChild(renderSimilar(section));
    }

    return card;
  }

  function renderReport(report) {
    var frag = document.createDocumentFragment();
    if (report.repo) frag.appendChild(renderRepo(report.repo));
    frag.appendChild(renderOverview(report));

    var cards = el('ul', 'cards');
    (report.sections || []).forEach(function (section) {
      cards.appendChild(renderCard(section));
    });
    frag.appendChild(cards);
    return frag;
  }

  /* ---------- page wiring ---------- */

  function init() {
    var input = document.getElementById('repo-input');
    var checkBtn = document.getElementById('check-btn');
    var clearBtn = document.getElementById('clear-btn');
    var errorEl = document.getElementById('input-error');
    var errorBox = document.getElementById('error-box');
    var loadingEl = document.getElementById('loading');
    var loadingText = document.getElementById('loading-text');
    var resultsEl = document.getElementById('results');
    var busy = false;
    var slowTimer = null;

    function clearError() {
      errorEl.hidden = true;
      errorBox.hidden = true;
      errorBox.textContent = '';
      input.classList.remove('invalid');
      input.removeAttribute('aria-invalid');
    }

    function showInputError() {
      errorEl.hidden = false;
      input.classList.add('invalid');
      input.setAttribute('aria-invalid', 'true');
      resultsEl.hidden = true;
      resultsEl.replaceChildren();
      input.focus();
    }

    function showErrorBox(message) {
      errorBox.textContent = message;
      errorBox.hidden = false;
      resultsEl.hidden = true;
      resultsEl.replaceChildren();
    }

    function setBusy(on) {
      busy = on;
      input.disabled = on;
      checkBtn.disabled = on;
      clearBtn.disabled = on;
      checkBtn.textContent = on ? 'Checking…' : 'Check project';
      loadingEl.hidden = !on;
      if (!on) {
        if (slowTimer) clearTimeout(slowTimer);
        slowTimer = null;
        loadingText.textContent = 'Fetching the project from GitHub and checking it…';
      }
    }

    function runCheck() {
      if (busy) return;
      if (!input.value.trim()) {
        showInputError();
        return;
      }
      clearError();
      resultsEl.hidden = true;
      resultsEl.replaceChildren();
      setBusy(true);
      slowTimer = setTimeout(function () {
        loadingText.textContent = 'Still working — fetching files and asking the AI can take a few seconds…';
      }, 6000);

      fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: input.value.trim() }),
      }).catch(function () {
        var netErr = new Error("Couldn't reach the README Check server. Make sure it is still running, then try again.");
        netErr.isNetwork = true;
        throw netErr;
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { res: res, data: data };
        });
      }).then(function (out) {
        if (!out.res.ok) {
          throw new Error((out.data && out.data.error) || 'Something went wrong while checking the project. Try again.');
        }
        resultsEl.replaceChildren(renderReport(out.data));
        resultsEl.hidden = false;
      }).catch(function (err) {
        showErrorBox((err && err.message) ? err.message : 'Something went wrong while checking the project. Try again.');
      }).then(function () {
        setBusy(false);
      });
    }

    checkBtn.addEventListener('click', runCheck);

    clearBtn.addEventListener('click', function () {
      if (busy) return;
      input.value = '';
      clearError();
      resultsEl.hidden = true;
      resultsEl.replaceChildren();
      input.focus();
    });

    input.addEventListener('input', function () {
      if (!errorEl.hidden || input.classList.contains('invalid')) {
        errorEl.hidden = true;
        input.classList.remove('invalid');
        input.removeAttribute('aria-invalid');
      }
      if (!errorBox.hidden) {
        errorBox.hidden = true;
        errorBox.textContent = '';
      }
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        runCheck();
      }
    });
  }

  if (typeof document !== 'undefined' && document.getElementById('repo-input')) {
    init();
  }
})();
