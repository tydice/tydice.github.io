/* tydice.github.io — posts.json 기반 정적 블로그 */
(function () {
  'use strict';

  var SITE_TITLE = 'tydice — 짧은 글과 스크랩';
  var ALL_TAG = '전체';

  var $ = function (sel) { return document.querySelector(sel); };

  var ui = {
    home: $('#home'),
    reader: $('#reader'),
    list: $('#post-list'),
    tags: $('#tag-filters'),
    count: $('#result-count'),
    empty: $('#empty'),
    search: $('#search'),
    themeBtn: $('#theme-toggle'),
    rTitle: $('#reader-title'),
    rDate: $('#reader-date'),
    rTags: $('#reader-tags'),
    rSource: $('#reader-source'),
    rBody: $('#reader-body'),
    rNote: $('#reader-note'),
    comments: $('#comments'),
    giscus: $('#giscus-container')
  };

  var state = {
    posts: [],
    bodies: Object.create(null),
    loading: Object.create(null),
    tag: ALL_TAG,
    query: '',
    view: 'home',
    slug: null,
    listScroll: 0,
    key: ''
  };

  /* ---------------- utilities ---------------- */

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function tagsOf(post) {
    return Array.isArray(post.tags) ? post.tags.filter(Boolean) : [];
  }

  function isScrap(post) {
    return post.type === 'scrap' || !!post.source;
  }

  function dateParts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }

  function shortDate(iso) {
    var p = dateParts(iso);
    if (!p) return iso || '';
    return p.y + '.' + String(p.m).padStart(2, '0') + '.' + String(p.d).padStart(2, '0');
  }

  function longDate(iso) {
    var p = dateParts(iso);
    if (!p) return iso || '';
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    var weekday = '';
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d));
    if (!isNaN(dt.getTime())) weekday = ' ' + days[dt.getUTCDay()] + '요일';
    return p.y + '년 ' + p.m + '월 ' + p.d + '일' + weekday;
  }

  function domainOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); }
    catch (e) { return url || ''; }
  }

  /* ---------------- markdown (small, dependency-free) ---------------- */

  function inlineMd(text) {
    var s = escapeHtml(text);
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (m, c) {
      codes.push(c);
      return '\u0000' + (codes.length - 1) + '\u0000';
    });

    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (m, alt, src) {
      return '<img src="' + src + '" alt="' + alt + '" loading="lazy">';
    });

    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, href) {
      var external = /^https?:\/\//i.test(href);
      var attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a href="' + href + '"' + attrs + '>' + label + '</a>';
    });

    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\w*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w_])_([^_\n]+)_/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');

    s = s.replace(/\u0000(\d+)\u0000/g, function (m, i) {
      return '<code>' + codes[+i] + '</code>';
    });

    return s;
  }

  function mdToHtml(src) {
    var lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var para = [];
    var i = 0;

    function flush() {
      if (!para.length) return;
      out.push('<p>' + inlineMd(para.join(' ')) + '</p>');
      para = [];
    }

    while (i < lines.length) {
      var line = lines[i];
      var t = line.trim();

      if (!t) { flush(); i++; continue; }

      var fence = /^```(\S*)/.exec(t);
      if (fence) {
        flush();
        i++;
        var buf = [];
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        var cls = fence[1] ? ' class="lang-' + escapeHtml(fence[1]) + '"' : '';
        out.push('<pre><code' + cls + '>' + escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }

      var heading = /^(#{1,6})\s+(.*)$/.exec(t);
      if (heading) {
        flush();
        var level = heading[1].length;
        var tag = level <= 2 ? 'h2' : level === 3 ? 'h3' : 'h4';
        out.push('<' + tag + '>' + inlineMd(heading[2]) + '</' + tag + '>');
        i++;
        continue;
      }

      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
        flush();
        out.push('<hr>');
        i++;
        continue;
      }

      if (/^>/.test(t)) {
        flush();
        var quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push('<blockquote>' + mdToHtml(quote.join('\n')) + '</blockquote>');
        continue;
      }

      if (/^[-*+]\s+/.test(t)) {
        flush();
        var items = [];
        while (i < lines.length) {
          var lt = lines[i].trim();
          if (!lt) {
            var nextLine = null;
            for (var k = i + 1; k < lines.length; k++) {
              if (lines[k].trim()) { nextLine = lines[k].trim(); break; }
            }
            if (nextLine && /^[-*+]\s+/.test(nextLine)) { i++; continue; }
            break;
          }
          var li = /^[-*+]\s+(.*)$/.exec(lt);
          if (li) { items.push(li[1]); i++; continue; }
          if (/^\s{2,}/.test(lines[i]) && items.length) {
            items[items.length - 1] += ' ' + lt;
            i++;
            continue;
          }
          break;
        }
        out.push('<ul>' + items.map(function (x) { return '<li>' + inlineMd(x) + '</li>'; }).join('') + '</ul>');
        continue;
      }

      if (/^\d+[.)]\s+/.test(t)) {
        flush();
        var items2 = [];
        while (i < lines.length) {
          var lt2 = lines[i].trim();
          if (!lt2) { break; }
          var li2 = /^\d+[.)]\s+(.*)$/.exec(lt2);
          if (li2) { items2.push(li2[1]); i++; continue; }
          if (/^\s{2,}/.test(lines[i]) && items2.length) {
            items2[items2.length - 1] += ' ' + lt2;
            i++;
            continue;
          }
          break;
        }
        out.push('<ol>' + items2.map(function (x) { return '<li>' + inlineMd(x) + '</li>'; }).join('') + '</ol>');
        continue;
      }

      para.push(t);
      i++;
    }

    flush();
    return out.join('\n');
  }

  function plainText(md) {
    return String(md || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[#>*_`~\[\]()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* ---------------- data ---------------- */

  function loadPosts() {
    return fetch('posts.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('posts.json ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var list = Array.isArray(data) ? data : (data && data.posts) || [];
        state.posts = list
          .filter(function (p) { return p && p.slug && p.title; })
          .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
        prefetchBodies();
      });
  }

  function bodyOf(post) {
    if (post.slug in state.bodies) return Promise.resolve(state.bodies[post.slug]);
    if (post.slug in state.loading) return state.loading[post.slug];

    var url = post.file;
    var req = url
      ? fetch(url, { cache: 'no-cache' }).then(function (res) {
          if (!res.ok) throw new Error(url + ' ' + res.status);
          return res.text();
        })
      : Promise.resolve(post.content || '');

    state.loading[post.slug] = req.then(function (text) {
      state.bodies[post.slug] = text;
      delete state.loading[post.slug];
      return text;
    }, function (err) {
      delete state.loading[post.slug];
      state.bodies[post.slug] = '';
      throw err;
    });

    return state.loading[post.slug];
  }

  function prefetchBodies() {
    var jobs = state.posts.map(function (post) {
      return bodyOf(post).catch(function () {});
    });
    Promise.all(jobs).then(function () {
      state.posts.forEach(function (post) { post._hay = null; });
      if (state.query.trim() && state.view === 'home') renderList();
    });
  }

  function haystack(post) {
    if (!post._hay) {
      post._hay = [
        post.title,
        post.summary,
        tagsOf(post).join(' '),
        post.source && post.source.title,
        plainText(state.bodies[post.slug] || '')
      ].filter(Boolean).join(' ').toLowerCase();
    }
    return post._hay;
  }

  /* ---------------- home view ---------------- */

  function tagCounts() {
    var counts = Object.create(null);
    state.posts.forEach(function (post) {
      tagsOf(post).forEach(function (tag) {
        counts[tag] = (counts[tag] || 0) + 1;
      });
    });
    return counts;
  }

  function renderTags() {
    var counts = tagCounts();
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); });
    var frag = document.createDocumentFragment();

    function chip(label, count, value) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tag-chip';
      b.setAttribute('aria-pressed', String(state.tag === value));
      b.textContent = label;
      if (typeof count === 'number') {
        var n = document.createElement('span');
        n.className = 'n';
        n.textContent = String(count);
        b.appendChild(n);
      }
      b.addEventListener('click', function () { setTag(value); });
      return b;
    }

    frag.appendChild(chip('전체', state.posts.length, ALL_TAG));
    names.forEach(function (name) { frag.appendChild(chip(name, counts[name], name)); });

    ui.tags.textContent = '';
    ui.tags.appendChild(frag);
  }

  function matches(post) {
    if (state.tag !== ALL_TAG && tagsOf(post).indexOf(state.tag) === -1) return false;
    var q = state.query.trim().toLowerCase();
    if (!q) return true;
    var hay = haystack(post);
    return q.split(/\s+/).every(function (token) { return hay.indexOf(token) !== -1; });
  }

  function renderList() {
    var posts = state.posts.filter(matches);
    var frag = document.createDocumentFragment();

    posts.forEach(function (post) {
      var li = document.createElement('li');
      li.className = 'post-item';

      var a = document.createElement('a');
      a.href = '#post=' + encodeURIComponent(post.slug);
      a.setAttribute('aria-label', post.title);

      var top = document.createElement('div');
      top.className = 'post-top';

      var time = document.createElement('time');
      time.dateTime = post.date || '';
      time.textContent = shortDate(post.date);
      top.appendChild(time);

      if (isScrap(post)) {
        var badge = document.createElement('span');
        badge.className = 'badge scrap';
        badge.textContent = '스크랩';
        top.appendChild(badge);
      } else if (post.type === 'archive') {
        var b2 = document.createElement('span');
        b2.className = 'badge';
        b2.textContent = '아카이브';
        top.appendChild(b2);
      }

      if (post.source) {
        var src = document.createElement('span');
        src.textContent = domainOf(post.source.url);
        top.appendChild(src);
      }

      var h2 = document.createElement('h2');
      h2.textContent = post.title;

      a.appendChild(top);
      a.appendChild(h2);

      if (post.summary) {
        var p = document.createElement('p');
        p.className = 'summary';
        p.textContent = post.summary;
        a.appendChild(p);
      }

      var tags = tagsOf(post);
      if (tags.length) {
        var tl = document.createElement('div');
        tl.className = 'tags-line';
        tags.forEach(function (tag) {
          var s = document.createElement('span');
          s.textContent = '#' + tag;
          tl.appendChild(s);
        });
        a.appendChild(tl);
      }

      li.appendChild(a);
      frag.appendChild(li);
    });

    ui.list.textContent = '';
    ui.list.appendChild(frag);

    var empty = posts.length === 0;
    ui.empty.hidden = !empty;
    if (empty) {
      if (state.query.trim()) {
        ui.empty.innerHTML = '<strong>검색 결과가 없습니다</strong>다른 단어로 찾아보거나 태그를 바꿔 보세요.';
      } else {
        ui.empty.innerHTML = '<strong>아직 이 태그에 글이 없습니다</strong>다른 태그를 골라 보세요.';
      }
    }

    if (state.query.trim()) {
      ui.count.textContent = '검색 결과 ' + posts.length + '개';
    } else if (state.tag !== ALL_TAG) {
      ui.count.textContent = '#' + state.tag + ' ' + posts.length + '개';
    } else {
      ui.count.textContent = '글 ' + posts.length + '개';
    }
  }

  function setTag(tag) {
    if (tag === ALL_TAG) {
      history.pushState(null, '', location.pathname + location.search);
      state.query = '';
      if (ui.search) ui.search.value = '';
      route();
      return;
    }
    location.hash = 'tag=' + encodeURIComponent(tag);
  }

  /* ---------------- reader view ---------------- */

  function renderSource(post) {
    ui.rSource.textContent = '';
    if (!post.source || !post.source.url) return;

    var a = document.createElement('a');
    a.className = 'source-card';
    a.href = post.source.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    var label = document.createElement('span');
    label.className = 'source-label';
    label.textContent = '원문';

    var title = document.createElement('span');
    title.className = 'source-title';
    title.textContent = post.source.title || domainOf(post.source.url);

    var url = document.createElement('span');
    url.className = 'source-url';
    url.textContent = domainOf(post.source.url) + ' ↗';

    a.appendChild(label);
    a.appendChild(title);
    a.appendChild(url);
    ui.rSource.appendChild(a);
  }

  function renderReaderTags(post) {
    ui.rTags.textContent = '';
    tagsOf(post).forEach(function (tag) {
      var a = document.createElement('a');
      a.href = '#tag=' + encodeURIComponent(tag);
      a.textContent = '#' + tag;
      ui.rTags.appendChild(a);
    });
  }

  function showPost(slug) {
    var post = state.posts.filter(function (p) { return p.slug === slug; })[0];
    if (!post) {
      history.replaceState(null, '', location.pathname + location.search);
      route();
      return;
    }

    if (state.view === 'home') state.listScroll = window.scrollY;

    state.view = 'post';
    state.slug = slug;
    state.key = 'post|' + slug;

    ui.home.hidden = true;
    ui.reader.hidden = false;

    ui.rTitle.textContent = post.title;
    ui.rDate.dateTime = post.date || '';
    ui.rDate.textContent = longDate(post.date);
    renderReaderTags(post);
    renderSource(post);

    ui.rNote.hidden = !post.note;
    ui.rNote.textContent = post.note || '';

    ui.rBody.innerHTML = '<p class="skeleton">불러오는 중…</p>';
    document.title = post.title + ' — tydice';

    if (ui.comments) ui.comments.hidden = false;
    mountGiscus(post.slug);

    window.scrollTo(0, 0);

    bodyOf(post).then(function (text) {
      if (state.slug !== slug) return;
      var isHtml = /\.html?$/i.test(post.file || '') || post.format === 'html';
      ui.rBody.innerHTML = isHtml ? text : mdToHtml(text);
      post._hay = null;
    }).catch(function () {
      if (state.slug !== slug) return;
      ui.rBody.innerHTML = '<p>글 본문을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>';
    });
  }

  function showHome() {
    var fromPost = state.view === 'post';
    state.view = 'home';
    state.slug = null;
    state.key = 'home|' + state.tag;

    ui.reader.hidden = true;
    ui.home.hidden = false;
    document.title = SITE_TITLE;

    clearGiscus();

    renderTags();
    renderList();

    if (fromPost) window.scrollTo(0, state.listScroll);
  }

  /* ---------------- routing ---------------- */

  function parseHash() {
    var raw = location.hash.replace(/^#/, '');
    if (!raw) return {};
    try { raw = decodeURIComponent(raw); } catch (e) { /* keep as is */ }
    if (raw.indexOf('post=') === 0) return { post: raw.slice(5) };
    if (raw.indexOf('tag=') === 0) return { tag: raw.slice(4) };
    return {};
  }

  function route() {
    var h = parseHash();

    if (h.post) {
      if (state.key !== 'post|' + h.post) showPost(h.post);
      return;
    }

    var tag = h.tag || ALL_TAG;
    if (tag !== state.tag) {
      state.tag = tag;
      state.key = '';
    }
    if (state.key !== 'home|' + state.tag) showHome();
  }

  /* ---------------- giscus comments ---------------- */

  var GISCUS_ORIGIN = 'https://giscus.app';
  var GISCUS = {
    repo: 'tydice/tydice.github.io',
    repoId: 'MDEwOlJlcG9zaXRvcnkxODUwMjI5NjU=',
    category: 'General',
    categoryId: 'DIC_kwDOCwc59c4DMe2u'
  };

  function giscusTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function clearGiscus() {
    if (!ui.giscus) return;
    ui.giscus.textContent = '';
    ui.giscus.dataset.slug = '';
  }

  function mountGiscus(slug) {
    if (!ui.giscus || !slug) return;

    clearGiscus();
    ui.giscus.dataset.slug = slug;

    /* giscus 는 script 의 부모 요소 안에 iframe 을 그립니다.
       글을 옮길 때마다 새 host 를 만들어 이전 iframe 과 script 를 통째로 떼어냅니다. */
    var host = document.createElement('div');
    host.className = 'giscus-host';
    ui.giscus.appendChild(host);

    var s = document.createElement('script');
    s.src = GISCUS_ORIGIN + '/client.js';
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.setAttribute('data-repo', GISCUS.repo);
    s.setAttribute('data-repo-id', GISCUS.repoId);
    s.setAttribute('data-category', GISCUS.category);
    s.setAttribute('data-category-id', GISCUS.categoryId);
    s.setAttribute('data-mapping', 'specific');
    s.setAttribute('data-term', slug);
    s.setAttribute('data-strict', '0');
    s.setAttribute('data-reactions-enabled', '1');
    s.setAttribute('data-emit-metadata', '0');
    s.setAttribute('data-input-position', 'top');
    s.setAttribute('data-theme', giscusTheme());
    s.setAttribute('data-lang', 'ko');
    s.setAttribute('data-loading', 'lazy');
    host.appendChild(s);
  }

  function syncGiscusTheme() {
    if (!ui.giscus) return;
    var frames = ui.giscus.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) {
      var win = frames[i].contentWindow;
      if (!win) continue;
      win.postMessage({ giscus: { setConfig: { theme: giscusTheme() } } }, GISCUS_ORIGIN);
    }
  }

  /* data-loading="lazy" 라서 iframe 이 나중에 붙습니다.
     그 사이에 테마를 바꾸면 setConfig 메시지가 갈 곳이 없으므로,
     iframe 이 생길 때마다 현재 테마를 다시 보내 맞춥니다. */
  function watchGiscusFrames() {
    if (!ui.giscus) return;
    var known = [];

    function watch(frame) {
      if (known.indexOf(frame) !== -1) return;
      known.push(frame);
      frame.addEventListener('load', function () {
        syncGiscusTheme();
        setTimeout(syncGiscusTheme, 400);
      });
      setTimeout(syncGiscusTheme, 300);
      setTimeout(syncGiscusTheme, 1500);
    }

    function scan() {
      if (!ui.giscus) return;
      var frames = ui.giscus.querySelectorAll('iframe');
      if (!frames.length) { known.length = 0; return; }
      for (var i = 0; i < frames.length; i++) watch(frames[i]);
    }

    if (window.MutationObserver) {
      new MutationObserver(scan).observe(ui.giscus, { childList: true, subtree: true });
    }
    scan();
  }

  /* ---------------- theme ---------------- */

  function initTheme() {
    var apply = function (mode) {
      document.documentElement.dataset.theme = mode;
      ui.themeBtn.setAttribute('aria-label', mode === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    };

    apply(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

    ui.themeBtn.addEventListener('click', function () {
      var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      apply(next);
      syncGiscusTheme();
      try { localStorage.setItem('tydice-theme', next); } catch (e) {}
    });
  }

  /* ---------------- search & keys ---------------- */

  function initSearch() {
    var timer = null;
    ui.search.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.query = ui.search.value;
        if (state.view !== 'home') {
          history.pushState(null, '', location.pathname + location.search);
          state.key = '';
          route();
        } else {
          renderList();
        }
      }, 70);
    });
  }

  function isTyping(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function initKeys() {
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && !isTyping(e.target) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        ui.search.focus();
        return;
      }
      if (e.key === 'Escape') {
        if (document.activeElement === ui.search) {
          ui.search.value = '';
          state.query = '';
          renderList();
          ui.search.blur();
          return;
        }
        if (state.view === 'post') {
          history.pushState(null, '', location.pathname + location.search);
          state.key = '';
          route();
        }
      }
    });
  }

  function initBackLinks() {
    document.querySelectorAll('[data-back]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        history.pushState(null, '', location.pathname + location.search);
        state.key = '';
        route();
      });
    });
  }

  /* ---------------- boot ---------------- */

  function boot() {
    initTheme();
    initSearch();
    initKeys();
    initBackLinks();
    watchGiscusFrames();

    window.addEventListener('hashchange', route);
    window.addEventListener('popstate', route);

    loadPosts().then(function () {
      state.key = '';
      route();
    }).catch(function () {
      ui.list.innerHTML = '';
      ui.empty.hidden = false;
      ui.empty.innerHTML = '<strong>글 목록을 불러오지 못했습니다</strong>잠시 후 다시 열어 주세요.';
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
