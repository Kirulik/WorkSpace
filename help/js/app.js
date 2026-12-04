(function () {
  "use strict";

  var data = window.HELP_DATA;
  if (!data || !data.sections) {
    document.getElementById("content").innerHTML =
      "<p class=\"welcome\">Данные справки не загружены. Пересоберите пакет: <code>python _build_help.py</code></p>";
    return;
  }

  var navEl = document.getElementById("nav");
  var contentEl = document.getElementById("content");
  var titleEl = document.getElementById("page-title");
  var leadEl = document.getElementById("page-lead");
  var searchEl = document.getElementById("search");
  var resultsEl = document.getElementById("search-results");
  var tocEl = document.getElementById("toc");
  var tocNavEl = document.getElementById("toc-nav");
  var brandEl = document.getElementById("brand-home");
  var mainEl = document.querySelector("main.main") || contentEl.parentElement;

  var currentId = null;
  var currentAnchor = null;
  var tocSuppressed = false;
  var tocUnlocked = false;
  var tocSyncingFromClick = false;
  var tocSpyRaf = 0;
  var tocSpyUnlockTimer = 0;

  function byId(id) {
    for (var i = 0; i < data.sections.length; i++) {
      if (data.sections[i].id === id) return data.sections[i];
    }
    return null;
  }

  function clearHash() {
    if (!location.hash) return;
    history.replaceState(null, "", location.pathname + location.search);
  }

  function setHash(sectionId, anchor) {
    var h = "#" + sectionId;
    if (anchor) h += "/" + anchor;
    if (location.hash !== h) {
      location.hash = h;
    }
  }

  function parseHash() {
    var raw = (location.hash || "").replace(/^#/, "");
    if (!raw) return { sectionId: null, anchor: null };
    var parts = raw.split("/");
    return { sectionId: parts[0] || null, anchor: parts[1] || null };
  }

  function shortEntryTitle(title) {
    var t = String(title || "").replace(/`/g, "").trim();
    var parts = t.split(/\s*[—\-]\s*/);
    return (parts[0] || t).trim();
  }

  function sectionEntries(sectionId) {
    return (data.entries || []).filter(function (e) {
      return e.sectionId === sectionId;
    });
  }

  function hideToc() {
    tocEl.classList.add("hidden");
    tocNavEl.innerHTML = "";
  }

  function shouldShowToc() {
    return (
      tocUnlocked &&
      !!currentId &&
      !tocSuppressed &&
      !String(searchEl.value || "").trim()
    );
  }

  function pauseTocSpy(ms) {
    tocSyncingFromClick = true;
    if (tocSpyUnlockTimer) clearTimeout(tocSpyUnlockTimer);
    tocSpyUnlockTimer = setTimeout(function () {
      tocSyncingFromClick = false;
      tocSpyUnlockTimer = 0;
    }, ms || 650);
  }

  function setTocActive(anchor) {
    currentAnchor = anchor || null;
    var buttons = tocNavEl.querySelectorAll("button");
    var activeBtn = null;
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      if (btn.dataset.anchor === currentAnchor) {
        btn.classList.add("active");
        activeBtn = btn;
      } else {
        btn.classList.remove("active");
      }
    }
    if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
      var btnRect = activeBtn.getBoundingClientRect();
      var tocRect = tocEl.getBoundingClientRect();
      if (btnRect.top < tocRect.top + 4 || btnRect.bottom > tocRect.bottom - 4) {
        activeBtn.scrollIntoView({ block: "nearest" });
      }
    }
  }

  function updateTocFromScroll() {
    if (!shouldShowToc() || !currentId || tocSyncingFromClick) return;
    if (tocEl.classList.contains("hidden")) return;
    var entries = sectionEntries(currentId);
    if (!entries.length) return;

    var probe = Math.min(170, Math.max(90, window.innerHeight * 0.2));
    var bestId = null;
    for (var i = 0; i < entries.length; i++) {
      var el = document.getElementById(entries[i].id);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= probe) {
        bestId = entries[i].id;
      }
    }
    if (!bestId) {
      for (var j = 0; j < entries.length; j++) {
        var el2 = document.getElementById(entries[j].id);
        if (!el2) continue;
        if (el2.getBoundingClientRect().bottom > 40) {
          bestId = entries[j].id;
          break;
        }
      }
    }
    if (!bestId || bestId === currentAnchor) return;

    setTocActive(bestId);
    var desired = "#" + currentId + "/" + bestId;
    if (location.hash !== desired) {
      history.replaceState(null, "", location.pathname + location.search + desired);
    }
  }

  function onScrollSpy() {
    if (tocSpyRaf) return;
    tocSpyRaf = requestAnimationFrame(function () {
      tocSpyRaf = 0;
      updateTocFromScroll();
    });
  }

  function renderToc(sectionId, activeAnchor) {
    if (!shouldShowToc()) {
      hideToc();
      return;
    }
    var entries = sectionEntries(sectionId);
    if (!entries.length) {
      hideToc();
      return;
    }
    tocNavEl.innerHTML = "";
    entries.forEach(function (e) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = shortEntryTitle(e.title);
      btn.title = e.title;
      btn.dataset.anchor = e.id;
      if (e.id === activeAnchor) btn.className = "active";
      btn.addEventListener("click", function () {
        if (currentId === sectionId) {
          pauseTocSpy(700);
          setTocActive(e.id);
          setHash(sectionId, e.id);
          scrollToEntry(e.id);
          return;
        }
        showSection(sectionId, e.id, true);
      });
      tocNavEl.appendChild(btn);
    });
    tocEl.classList.remove("hidden");
  }

  function renderNav() {
    navEl.innerHTML = "";
    data.sections.forEach(function (sec) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = sec.title;
      btn.dataset.id = sec.id;
      if (sec.id === currentId) btn.className = "active";
      btn.addEventListener("click", function () {
        tocUnlocked = true;
        tocSuppressed = false;
        showSection(sec.id, null, true);
      });
      navEl.appendChild(btn);
    });
  }

  function stripSectionChrome(html) {
    // Заголовок раздела и вступление уже показаны в .top — убираем дубли из markdown HTML.
    var out = String(html || "");
    out = out.replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/i, "");
    out = out.replace(/^\s*<p>[\s\S]*?<\/p>\s*/i, "");
    // Источники сведений не нужны в web-справке.
    out = out.replace(
      /<p>\s*<em>\s*Источники сведений:?\s*<\/em>[\s\S]*?<\/p>/gi,
      ""
    );
    return out;
  }

  var PASCAL_KEYWORDS = {
    and: 1, array: 1, as: 1, asm: 1, begin: 1, case: 1, class: 1, const: 1,
    constructor: 1, destructor: 1, div: 1, do: 1, downto: 1, else: 1, end: 1,
    except: 1, exports: 1, false: 1, file: 1, finally: 1, for: 1, function: 1,
    goto: 1, if: 1, implementation: 1, in: 1, inherited: 1, inline: 1,
    interface: 1, is: 1, label: 1, library: 1, mod: 1, nil: 1, not: 1,
    object: 1, of: 1, or: 1, packed: 1, procedure: 1, program: 1, property: 1,
    raise: 1, record: 1, repeat: 1, result: 1, set: 1, shl: 1, shr: 1,
    string: 1, then: 1, threadvar: 1, to: 1, true: 1, try: 1, type: 1, unit: 1,
    until: 1, uses: 1, var: 1, while: 1, with: 1, xor: 1, out: 1, absolute: 1,
  };

  var PASCAL_TYPES = {
    boolean: 1, byte: 1, cardinal: 1, char: 1, currency: 1, double: 1,
    extended: 1, int64: 1, integer: 1, longint: 1, longword: 1, pointer: 1,
    real: 1, shortint: 1, single: 1, smallint: 1, tdatetime: 1, tobject: 1,
    variant: 1, widechar: 1, widestring: 1, word: 1, ansistring: 1, nativeint: 1,
  };

  function highlightPascal(src) {
    var s = String(src || "");
    var out = "";
    var i = 0;
    var n = s.length;

    function takeWhile(pred) {
      var start = i;
      while (i < n && pred(s.charAt(i))) i++;
      return s.slice(start, i);
    }

    while (i < n) {
      var ch = s.charAt(i);

      // строка '...'
      if (ch === "'") {
        i++;
        var str = "'";
        while (i < n) {
          var c = s.charAt(i++);
          str += c;
          if (c === "'") {
            if (i < n && s.charAt(i) === "'") {
              str += s.charAt(i++);
              continue;
            }
            break;
          }
        }
        out += '<span class="tok-str">' + escapeHtml(str) + "</span>";
        continue;
      }

      // // комментарий
      if (ch === "/" && i + 1 < n && s.charAt(i + 1) === "/") {
        var line = takeWhile(function (c) {
          return c !== "\n";
        });
        out += '<span class="tok-cmt">' + escapeHtml(line) + "</span>";
        continue;
      }

      // { ... } комментарий
      if (ch === "{") {
        var brace = "{";
        i++;
        while (i < n) {
          var bc = s.charAt(i++);
          brace += bc;
          if (bc === "}") break;
        }
        out += '<span class="tok-cmt">' + escapeHtml(brace) + "</span>";
        continue;
      }

      // (* ... *) комментарий
      if (ch === "(" && i + 1 < n && s.charAt(i + 1) === "*") {
        var blk = "(*";
        i += 2;
        while (i < n) {
          if (s.charAt(i) === "*" && i + 1 < n && s.charAt(i + 1) === ")") {
            blk += "*)";
            i += 2;
            break;
          }
          blk += s.charAt(i++);
        }
        out += '<span class="tok-cmt">' + escapeHtml(blk) + "</span>";
        continue;
      }

      // число
      if (/[0-9]/.test(ch) || (ch === "-" && i + 1 < n && /[0-9]/.test(s.charAt(i + 1)))) {
        var num = "";
        if (ch === "-") {
          num += ch;
          i++;
        }
        num += takeWhile(function (c) {
          return /[0-9.]/.test(c);
        });
        out += '<span class="tok-num">' + escapeHtml(num) + "</span>";
        continue;
      }

      // идентификатор / keyword / type
      if (/[A-Za-z_]/.test(ch)) {
        var id = takeWhile(function (c) {
          return /[A-Za-z0-9_]/.test(c);
        });
        var low = id.toLowerCase();
        if (PASCAL_KEYWORDS[low]) {
          out += '<span class="tok-kw">' + escapeHtml(id) + "</span>";
        } else if (PASCAL_TYPES[low]) {
          out += '<span class="tok-type">' + escapeHtml(id) + "</span>";
        } else {
          out += escapeHtml(id);
        }
        continue;
      }

      out += escapeHtml(ch);
      i++;
    }
    return out;
  }

  function applySyntaxHighlight() {
    var blocks = contentEl.querySelectorAll("pre");
    for (var b = 0; b < blocks.length; b++) {
      var pre = blocks[b];
      if (pre.getAttribute("data-hl") === "1") continue;
      var codeEl = pre.querySelector("code");
      var raw = codeEl ? codeEl.textContent : pre.textContent;
      pre.innerHTML = '<code class="language-pascal">' + highlightPascal(raw) + "</code>";
      pre.setAttribute("data-hl", "1");
    }
  }

  function showWelcome() {
    currentId = null;
    currentAnchor = null;
    tocSuppressed = false;
    tocUnlocked = false;
    titleEl.textContent = data.title || "UniServer Script API";
    leadEl.textContent = "Выберите раздел слева или воспользуйтесь поиском.";
    var list = data.sections
      .map(function (s) {
        return "<li><strong>" + escapeHtml(s.title) + "</strong> — " + s.entryCount + " элементов</li>";
      })
      .join("");
    contentEl.innerHTML =
      '<div class="welcome"><p>Автономная справка Script API. Открывается через <code>index.html</code> без веб-сервера.</p><ul>' +
      list +
      "</ul></div>";
    hideToc();
    renderNav();
    clearHash();
  }

  function scrollRoot() {
    return mainEl || document.scrollingElement || document.documentElement;
  }

  function scrollToEntry(anchor) {
    var el = document.getElementById(anchor);
    if (!el) return;
    var target = el;
    var node = el;
    while (node && node !== contentEl) {
      var prev = node.previousElementSibling;
      if (prev && prev.tagName === "HR") {
        target = prev;
        break;
      }
      node = node.parentElement;
    }
    var root = scrollRoot();
    if (root && root !== document.documentElement && root !== document.body) {
      var rootRect = root.getBoundingClientRect();
      var targetRect = target.getBoundingClientRect();
      root.scrollTop += targetRect.top - rootRect.top;
    } else {
      target.scrollIntoView({ block: "start" });
    }
  }

  function showSection(sectionId, anchor, updateHash) {
    var sec = byId(sectionId);
    if (!sec) {
      showWelcome();
      return;
    }
    currentId = sectionId;
    currentAnchor = anchor || null;
    titleEl.textContent = sec.title;
    leadEl.textContent = sec.intro || "";
    contentEl.innerHTML = stripSectionChrome(sec.html);
    applySyntaxHighlight();
    renderNav();
    renderToc(sectionId, currentAnchor);
    if (updateHash) setHash(sectionId, anchor || null);
    if (anchor) {
      pauseTocSpy(800);
      requestAnimationFrame(function () {
        scrollToEntry(anchor);
      });
    } else {
      var root = scrollRoot();
      if (root) root.scrollTop = 0;
      window.scrollTo(0, 0);
    }
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normalize(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/ё/g, "е");
  }

  function entryName(title) {
    // "_ToStr — …" / "`_ToStr` — …" → имя функции
    var t = String(title || "").replace(/`/g, "");
    var m = t.match(/^([^\s—\-]+)/);
    return m ? normalize(m[1]) : normalize(t);
  }

  function scoreHit(query, title, sectionTitle, bodyText, kind) {
    var q = normalize(query);
    var name = entryName(title);
    var titleN = normalize(title);
    var secN = normalize(sectionTitle);
    var bodyN = normalize(bodyText || "");
    var score = 0;

    if (name === q) score += 1000;
    else if (name.indexOf(q) === 0) score += 800;
    else if (name.indexOf(q) !== -1) score += 600;

    if (titleN.indexOf(q) !== -1) score += 300;
    if (secN.indexOf(q) !== -1) score += 200;
    if (kind === "section" && secN.indexOf(q) !== -1) score += 150;

    // совпадение только в длинном тексте карточки — слабый приоритет
    if (bodyN.indexOf(q) !== -1) score += 20;

    // чуть выше более короткие имена при равном качестве
    score += Math.max(0, 40 - name.length);

    return score;
  }

  function search(query) {
    var qRaw = String(query || "").trim();
    var q = normalize(qRaw);
    if (!q) {
      resultsEl.classList.add("hidden");
      resultsEl.innerHTML = "";
      if (!tocSuppressed && currentId) renderToc(currentId, currentAnchor);
      return;
    }
    hideToc();
    var tokens = q.split(/\s+/).filter(Boolean);
    var hits = [];

    data.entries.forEach(function (e) {
      var titleN = normalize(e.title);
      var bodyN = normalize(e.text);
      var hay = titleN + " " + bodyN;
      var ok = tokens.every(function (t) {
        return hay.indexOf(t) !== -1;
      });
      if (!ok) return;
      var sec = byId(e.sectionId);
      var sectionTitle = sec ? sec.title : e.sectionId;
      hits.push({
        kind: "entry",
        title: e.title,
        sectionId: e.sectionId,
        anchor: e.id,
        sectionTitle: sectionTitle,
        score: scoreHit(q, e.title, sectionTitle, e.text, "entry"),
      });
    });

    data.sections.forEach(function (s) {
      var hay = normalize(s.title + " " + s.intro + " " + s.text);
      var ok = tokens.every(function (t) {
        return hay.indexOf(t) !== -1;
      });
      if (!ok) return;
      hits.push({
        kind: "section",
        title: s.title,
        sectionId: s.id,
        anchor: null,
        sectionTitle: "Раздел",
        score: scoreHit(q, s.title, s.title, s.intro + " " + s.text, "section"),
      });
    });

    var seen = {};
    hits = hits.filter(function (h) {
      var k = h.sectionId + "::" + (h.anchor || "");
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });

    hits.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.title).localeCompare(String(b.title), "ru");
    });

    // отсечь слабые совпадения только по телу, если есть сильные по имени/заголовку
    var strong = hits.filter(function (h) {
      return h.score >= 200;
    });
    if (strong.length) hits = strong;

    hits = hits.slice(0, 40);
    if (!hits.length) {
      resultsEl.classList.remove("hidden");
      resultsEl.innerHTML = '<div class="search-hit"><strong>Ничего не найдено</strong></div>';
      return;
    }

    resultsEl.classList.remove("hidden");
    resultsEl.innerHTML = "";
    hits.forEach(function (h) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-hit";
      btn.innerHTML =
        "<strong>" +
        escapeHtml(h.title) +
        "</strong><span>" +
        escapeHtml(h.sectionTitle) +
        "</span>";
      btn.addEventListener("click", function () {
        tocSuppressed = false;
        showSection(h.sectionId, h.anchor, true);
        searchEl.value = "";
        resultsEl.classList.add("hidden");
      });
      resultsEl.appendChild(btn);
    });
  }

  brandEl.addEventListener("click", function () {
    tocSuppressed = false;
    tocUnlocked = false;
    searchEl.value = "";
    resultsEl.classList.add("hidden");
    showWelcome();
  });

  searchEl.addEventListener("focus", function () {
    tocSuppressed = true;
    hideToc();
  });

  searchEl.addEventListener("blur", function () {
    if (String(searchEl.value || "").trim()) return;
    tocSuppressed = false;
    if (currentId) renderToc(currentId, currentAnchor);
  });

  searchEl.addEventListener("input", function () {
    search(searchEl.value);
  });

  searchEl.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") {
      searchEl.value = "";
      resultsEl.classList.add("hidden");
      tocSuppressed = false;
      if (currentId) renderToc(currentId, currentAnchor);
      searchEl.blur();
    }
  });

  window.addEventListener("hashchange", function () {
    var p = parseHash();
    if (p.sectionId) showSection(p.sectionId, p.anchor, false);
    else showWelcome();
  });

  if (mainEl) {
    mainEl.addEventListener("scroll", onScrollSpy, { passive: true });
  }
  window.addEventListener("scroll", onScrollSpy, { passive: true });
  window.addEventListener("resize", onScrollSpy);

  var initial = parseHash();
  if (initial.sectionId) showSection(initial.sectionId, initial.anchor, false);
  else showWelcome();
})();
