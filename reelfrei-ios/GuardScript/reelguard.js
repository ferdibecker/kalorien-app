/*
 * Reelfrei – ReelGuard
 *
 * Wird von der App als WKUserScript (injectionTime: documentStart, nur Hauptframe)
 * in jede Seite von instagram.com injiziert. Die Datei enthält zwei Teile:
 *
 *  1. Eine reine, testbare Routen-Policy (classify / decide / fallbackTarget).
 *     Sie unterscheidet technisch zwischen
 *       - einem Reel, das aus einer Direktnachricht heraus geöffnet wird
 *         (erlaubt, aber nur genau dieser eine Reel-Code = "Grant"), und
 *       - dem Reels-Feed, Reel-zu-Reel-Wechseln und Reels aus anderen Quellen
 *         (blockiert).
 *
 *  2. Die Laufzeit-Schutzschichten im Browser:
 *       a) Prüfung beim Laden jeder Seite (volle Seitenladungen)
 *       b) History-Wächter (Instagram ist eine Single-Page-App: pushState/replaceState/popstate)
 *       c) Klick-Abfang (Link wird gar nicht erst geöffnet)
 *       d) URL-Polling als letztes Sicherheitsnetz
 *       e) Video-Sperre auf Reel-Seiten (kein Weiterwischen, kein Loop, nach dem Ende zurück zum Chat)
 *       f) DOM-Filter (Reels-Tab, vorgeschlagene Reels im Feed, Reels in Explore)
 *
 * Die App selbst liest weder Passwörter noch Formularinhalte; dieses Skript
 * fasst keine Eingabefelder an.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api; // Node-Tests: nur die Policy exportieren
  } else if (root && root.document) {
    api.install(root, root.__REELFREI_CONFIG || {});
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. Policy (rein, ohne DOM)
  // ---------------------------------------------------------------------------

  var DEFAULT_CONFIG = {
    hideAllFeedReels: false,          // auch Reels von gefolgten Accounts im Home-Feed ausblenden
    hideSuggestedPosts: false,        // auch vorgeschlagene Foto-Beiträge ausblenden
    hideExploreGrid: false,           // Explore nur noch als Suche (Raster komplett ausblenden)
    allowProfileReelsTab: false,      // Reels-Tab in Profilen erlauben
    allowSingleReelsOutsideDM: false, // einzelne Reels aus Feed/Profil öffnen (ohne Weiterwischen)
    returnAfterReelEnds: true,        // nach dem Ende eines DM-Reels zurück zum Chat
    debug: false,
    allowAnyHost: false               // nur für Tests außerhalb von instagram.com
  };

  // Unterpfade von /reels/, die keine einzelnen Reels, sondern Feeds sind
  // (z. B. /reels/audio/<id>/ = "alle Reels mit diesem Sound").
  var REELS_FEED_SEGMENTS = ['audio', 'tags', 'explore', 'effect', 'effects', 'topics',
    'trending', 'remix', 'templates', 'create', 'drafts', 'for_you', 'following'];

  // Erste Pfadsegmente, die keine Benutzernamen sind.
  var RESERVED_ROOTS = ['accounts', 'explore', 'direct', 'stories', 'p', 'reel', 'reels', 'tv',
    'about', 'legal', 'developer', 'web', 'api', 'graphql', 'challenge', 'emails', 'session',
    'oauth', 'privacy', 'press', 'directory', 'your_activity', 'ajax', 'static', 'data',
    'notifications', 'create', 'lite', 'threads'];

  function merge(cfg) {
    var out = {};
    var k;
    for (k in DEFAULT_CONFIG) { if (Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG, k)) out[k] = DEFAULT_CONFIG[k]; }
    if (cfg) { for (k in cfg) { if (Object.prototype.hasOwnProperty.call(cfg, k)) out[k] = cfg[k]; } }
    return out;
  }

  function splitPath(path) {
    if (typeof path !== 'string' || path.length === 0) return [];
    var p = path.split('#')[0].split('?')[0];
    return p.split('/').filter(function (s) { return s.length > 0; });
  }

  function normalizePath(path) {
    var seg = splitPath(path);
    return seg.length === 0 ? '/' : '/' + seg.join('/') + '/';
  }

  function isCode(s) { return typeof s === 'string' && /^[A-Za-z0-9_-]{5,}$/.test(s); }

  function has(obj, key) { return !!obj && Object.prototype.hasOwnProperty.call(obj, key); }

  /** Ordnet einen Instagram-Pfad einer Seitenart zu. */
  function classify(path) {
    var seg = splitPath(path);
    if (seg.length === 0) return { kind: 'home' };
    var s0 = seg[0].toLowerCase();
    var s1 = seg.length > 1 ? seg[1].toLowerCase() : '';

    switch (s0) {
      case 'reels':
        if (seg.length >= 2 && REELS_FEED_SEGMENTS.indexOf(s1) === -1 && isCode(seg[1])) {
          return { kind: 'reel', code: seg[1] };
        }
        return { kind: 'reelsFeed' };
      case 'reel':
      case 'tv':
        if (seg.length >= 2 && isCode(seg[1])) return { kind: 'reel', code: seg[1] };
        return { kind: 'reelsFeed' };
      case 'direct':
        if (s1 === 't' && seg[2]) return { kind: 'dmThread', thread: seg[2] };
        return { kind: 'dm' };
      case 'explore':
        if (s1 === 'search') return { kind: 'search' };
        return { kind: 'explore' };
      case 'stories':
        return { kind: 'stories' };
      case 'p':
        return { kind: 'post', code: seg[1] || null };
      default:
        if (RESERVED_ROOTS.indexOf(s0) !== -1) return { kind: 'other' };
        // Profil-Pfade: /<name>/, /<name>/reels/, /<name>/reel/<code>/, /<name>/p/<code>/
        if (s1 === 'reels') {
          if (seg[2] && isCode(seg[2])) return { kind: 'reel', code: seg[2], user: seg[0] };
          return { kind: 'profileReels', user: seg[0] };
        }
        if ((s1 === 'reel' || s1 === 'tv') && seg[2] && isCode(seg[2])) {
          return { kind: 'reel', code: seg[2], user: seg[0] };
        }
        if (s1 === 'p' && seg[2]) return { kind: 'post', code: seg[2], user: seg[0] };
        return { kind: 'profile', user: seg[0] };
    }
  }

  function allow(reason, extra) {
    var d = { allow: true, reason: reason };
    if (extra) { for (var k in extra) { if (has(extra, k)) d[k] = extra[k]; } }
    return d;
  }
  function block(reason) { return { allow: false, reason: reason }; }

  /**
   * Entscheidet, ob eine Navigation von `fromPath` nach `toPath` erlaubt ist.
   * `grants`: { <reelCode>: { returnTo, source } } – per DM freigegebene Reels.
   * Ergebnis: { allow, reason, grant? } – `grant` muss der Aufrufer speichern.
   */
  function decide(fromPath, toPath, grants, config) {
    config = merge(config);
    var to = classify(toPath);
    var from = fromPath == null ? { kind: 'none' } : classify(fromPath);

    switch (to.kind) {
      case 'reelsFeed':
        return block('reels-feed');
      case 'profileReels':
        return config.allowProfileReelsTab ? allow('profile-reels-tab-allowed') : block('profile-reels-tab');
      case 'reel':
        if (has(grants, to.code)) return allow('granted');
        if (from.kind === 'dmThread' || from.kind === 'dm') {
          return allow('from-dm', { grant: { code: to.code, returnTo: normalizePath(fromPath), source: 'dm' } });
        }
        if (from.kind === 'reel') return block('reel-to-reel');
        if (config.allowSingleReelsOutsideDM && from.kind !== 'none') {
          return allow('single-reel', { grant: { code: to.code, returnTo: normalizePath(fromPath), source: 'other' } });
        }
        return block('reel-not-from-dm');
      default:
        return allow('ok');
    }
  }

  /** Darf man auf diesem Pfad "stehen bleiben"? */
  function isSafeResting(path, grants, config) {
    config = merge(config);
    var c = classify(path);
    if (c.kind === 'reelsFeed') return false;
    if (c.kind === 'profileReels') return !!config.allowProfileReelsTab;
    if (c.kind === 'reel') return has(grants, c.code);
    return true;
  }

  /** Wohin nach einer Blockade? Bevorzugt zurück in den Chat, aus dem das Reel kam. */
  function fallbackTarget(fromPath, grants, config) {
    if (fromPath == null) return '/';
    var from = classify(fromPath);
    if (from.kind === 'reel' && has(grants, from.code)) return grants[from.code].returnTo || '/';
    if (isSafeResting(fromPath, grants, config)) return normalizePath(fromPath);
    return '/';
  }

  var SUGGESTED_RE = /(Suggested for you|Suggested post|Suggested reel|Vorgeschlagen|Für dich vorgeschlagen|Because you (liked|watched|follow)|Weil du|Based on your|Basierend auf)/i;
  var FOLLOW_BUTTON_RE = /^(Follow|Folgen)$/i;
  var REELS_HEADING_RE = /^(Reels|Suggested reels|Reels for you|Vorgeschlagene Reels|Reels für dich|Entdecke Reels|Explore reels)$/i;

  // ---------------------------------------------------------------------------
  // 2. Laufzeit im Browser
  // ---------------------------------------------------------------------------

  function install(win, userConfig) {
    if (win.__reelfrei) return win.__reelfrei;
    var config = merge(userConfig);
    var host = String((win.location && win.location.hostname) || '').toLowerCase();
    if (!config.allowAnyHost && !/(^|\.)instagram\.com$/.test(host)) return null;

    var doc = win.document;
    var store = sessionStore(win);
    var grants = store.getJSON('reelfrei.grants') || {};
    var lastPath = store.get('reelfrei.lastPath');   // letzter sicherer Pfad, auch über Neuladungen
    var currentPath = win.location.pathname;
    var prevPath = null;
    var blockedUntilSafe = false;
    var lockedVideo = null;
    var stats = { blockedNavigations: 0, blockedClicks: 0, hidden: 0, lastReason: null };

    var api = {
      config: config, stats: stats, classify: classify, decide: decide,
      grants: function () { return JSON.parse(JSON.stringify(grants)); }
    };
    win.__reelfrei = api;

    function post(msg) {
      try {
        if (win.webkit && win.webkit.messageHandlers && win.webkit.messageHandlers.reelfrei) {
          win.webkit.messageHandlers.reelfrei.postMessage(msg);
        }
      } catch (e) { /* ignorieren */ }
      if (config.debug && win.console) win.console.log('[reelfrei]', JSON.stringify(msg));
    }

    function applyGrant(d) {
      if (!d.grant) return;
      grants[d.grant.code] = { returnTo: d.grant.returnTo, source: d.grant.source, t: Date.now() };
      var codes = Object.keys(grants);
      if (codes.length > 100) {
        codes.sort(function (a, b) { return grants[a].t - grants[b].t; });
        codes.slice(0, codes.length - 100).forEach(function (c) { delete grants[c]; });
      }
      store.setJSON('reelfrei.grants', grants);
    }

    function routeChanged(newPath) {
      var changed = newPath !== currentPath;
      if (changed) { prevPath = currentPath; currentPath = newPath; lockedVideo = null; }
      store.set('reelfrei.lastPath', newPath);
      if (blockedUntilSafe) { blockedUntilSafe = false; setShield(false); changed = true; }
      if (changed) {
        post({ type: 'route', path: newPath, kind: classify(newPath).kind });
        scheduleFilter();
      }
    }

    function handleBlocked(d, fromPath, toPath, how) {
      stats.blockedNavigations++;
      stats.lastReason = d.reason;
      blockedUntilSafe = true;
      setShield(true);
      stopAllMedia();
      post({ type: 'blocked', reason: d.reason, path: toPath, how: how });
      var target = fallbackTarget(fromPath, grants, config);
      if (how === 'push' && normalizePath(fromPath) === target) {
        win.history.back(); // weich: Instagram rendert die vorherige Seite neu
      } else {
        win.location.replace(target);
      }
      win.setTimeout(function () {
        if (blockedUntilSafe && !isSafeResting(win.location.pathname, grants, config)) win.location.replace('/');
      }, 1500);
    }

    function evaluate(fromPath, toPath, how) {
      var d = decide(fromPath, toPath, grants, config);
      if (d.allow) { applyGrant(d); routeChanged(toPath); } else { handleBlocked(d, fromPath, toPath, how); }
      return d;
    }

    function resolvePath(href, anyInstagramHost) {
      if (href == null) return null;
      var u;
      try { u = new win.URL(String(href), win.location.href); } catch (e) { return null; }
      if (u.origin === win.location.origin) return u.pathname;
      if (anyInstagramHost && /(^|\.)instagram\.com$/i.test(u.hostname) && !/^l\./i.test(u.hostname)) return u.pathname;
      return null;
    }

    // --- Schild (verdeckt die Seite kurz während einer Umleitung) -------------
    function setShield(on) {
      if (!doc.documentElement) return;
      if (on) doc.documentElement.setAttribute('data-reelfrei-shield', '');
      else doc.documentElement.removeAttribute('data-reelfrei-shield');
    }

    function stopAllMedia() {
      var media = doc.querySelectorAll ? doc.querySelectorAll('video,audio') : [];
      for (var i = 0; i < media.length; i++) { try { media[i].pause(); } catch (e) { /* */ } }
    }

    // --- CSS --------------------------------------------------------------------
    function injectStyle() {
      var css = [
        'html[data-reelfrei-shield] body{visibility:hidden!important}',
        '[data-reelfrei-hidden]{display:none!important}',
        'a[href="/reels/"],a[href="/reels"],a[href^="/reels/?"]{display:none!important}'
      ].join('\n');
      var style = doc.createElement('style');
      style.id = 'reelfrei-style';
      style.textContent = css;
      (doc.head || doc.documentElement).appendChild(style);
    }

    // --- a) Prüfung beim Laden der Seite -------------------------------------
    var initial = decide(lastPath || null, currentPath, grants, config);
    if (doc.documentElement) injectStyle();
    if (initial.allow) {
      applyGrant(initial);
      store.set('reelfrei.lastPath', currentPath);
      post({ type: 'route', path: currentPath, kind: classify(currentPath).kind });
    } else {
      handleBlocked(initial, lastPath || null, currentPath, 'load');
    }

    // --- b) History-Wächter ----------------------------------------------------
    var HP = win.History && win.History.prototype;
    ['pushState', 'replaceState'].forEach(function (method) {
      var original = HP && HP[method];
      if (typeof original !== 'function') return;
      HP[method] = function (state, title, url) {
        var toPath = arguments.length >= 3 ? resolvePath(url, false) : null;
        if (toPath == null) return original.apply(this, arguments);
        var fromPath = win.location.pathname;
        var d = decide(fromPath, toPath, grants, config);
        // Original immer ausführen, damit Instagrams Router konsistent bleibt;
        // bei Blockade wird sofort zurückgeleitet (Schild verdeckt den Zwischenzustand).
        var result = original.apply(this, arguments);
        if (d.allow) { applyGrant(d); routeChanged(toPath); }
        else handleBlocked(d, fromPath, toPath, method === 'pushState' ? 'push' : 'replace');
        return result;
      };
    });

    win.addEventListener('popstate', function () {
      var toPath = win.location.pathname;
      if (toPath === currentPath && !blockedUntilSafe) return;
      evaluate(currentPath, toPath, 'pop');
    }, true);

    // --- c) Klick-Abfang --------------------------------------------------------
    doc.addEventListener('click', function (e) {
      var t = e.target;
      var a = t && t.closest ? t.closest('a[href]') : null;
      if (!a) return;
      var toPath = resolvePath(a.getAttribute('href'), true);
      if (toPath == null) return;
      var d = decide(win.location.pathname, toPath, grants, config);
      if (d.allow) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      stats.blockedClicks++;
      stats.lastReason = d.reason;
      post({ type: 'notice', reason: d.reason, path: toPath });
    }, true);

    // --- d) URL-Polling (falls Instagram die History-API umgeht) ---------------
    win.setInterval(function () {
      var p = win.location.pathname;
      if (p !== currentPath && !blockedUntilSafe) evaluate(currentPath, p, 'poll');
    }, 500);

    // --- e) Video-Sperre auf Reel-Seiten ---------------------------------------
    function visibleRatio(el) {
      if (!el || !el.getBoundingClientRect) return 0;
      var r = el.getBoundingClientRect();
      var vh = win.innerHeight || 1, vw = win.innerWidth || 1;
      var h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      var w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
      return (h * w) / (vh * vw);
    }

    function armVideo(video, code) {
      if (!config.returnAfterReelEnds) return;
      var unloop = function () { if (video.loop) video.loop = false; };
      unloop();
      video.addEventListener('timeupdate', unloop);
      video.addEventListener('ended', function () {
        var route = classify(win.location.pathname);
        if (route.kind !== 'reel' || route.code !== code || !has(grants, code)) return;
        var back = grants[code].returnTo || '/';
        post({ type: 'reelEnded', returnTo: back });
        if (prevPath != null && normalizePath(prevPath) === back) win.history.back();
        else win.location.replace(back);
      });
    }

    doc.addEventListener('play', function (e) {
      var v = e.target;
      if (!v || v.tagName !== 'VIDEO') return;
      if (blockedUntilSafe) { try { v.pause(); } catch (err) { /* */ } return; }
      var route = classify(win.location.pathname);
      if (route.kind !== 'reel' || !has(grants, route.code)) return;
      if (!lockedVideo || !lockedVideo.isConnected) { lockedVideo = v; armVideo(v, route.code); return; }
      if (v === lockedVideo) return;
      if (visibleRatio(v) > 0.4 && visibleRatio(lockedVideo) < 0.2) {
        // Ein anderes Video füllt den Bildschirm: es wurde zum nächsten Reel gewischt.
        try { v.pause(); } catch (err) { /* */ }
        handleBlocked(block('reel-swipe'), win.location.pathname, win.location.pathname, 'swipe');
      } else if (visibleRatio(v) < 0.25) {
        try { v.pause(); } catch (err) { /* */ } // kleine Vorschau ("Mehr Reels") nicht abspielen
      }
    }, true);

    // --- f) DOM-Filter ------------------------------------------------------------
    function hide(el, reason) {
      if (!el || el === doc.body || el === doc.documentElement || el.hasAttribute('data-reelfrei-hidden')) return;
      el.setAttribute('data-reelfrei-hidden', reason);
      stats.hidden++;
    }

    function isStop(el) {
      return !el || el === doc.body || el === doc.documentElement ||
        el.tagName === 'MAIN' || el.tagName === 'NAV' || el.tagName === 'ARTICLE';
    }

    // Steigt über Wrapper mit nur einem Kind auf, damit keine leeren Lücken bleiben.
    function collapse(el) {
      var node = el;
      while (node.parentElement && !isStop(node.parentElement) && node.parentElement.children.length === 1) {
        node = node.parentElement;
      }
      return node;
    }

    function reelLinksIn(node) {
      var out = [];
      var links = node.querySelectorAll('a[href*="/reel"], a[href*="/tv/"]');
      for (var i = 0; i < links.length; i++) {
        var p = resolvePath(links[i].getAttribute('href'), true);
        if (p != null && classify(p).kind === 'reel') out.push(links[i]);
      }
      return out;
    }

    function textLen(el) { return ((el && el.textContent) || '').replace(/\s+/g, ' ').trim().length; }

    // Kleinster Container um ein Reels-Karussell (mehrere Reel-Links), nie ein ganzer Feed.
    function clusterFor(a) {
      var node = a;
      var best = null;
      for (var i = 0; i < 10 && node.parentElement && !isStop(node.parentElement); i++) {
        node = node.parentElement;
        if (node.querySelector('article')) break;
        if (reelLinksIn(node).length >= 2) { best = node; break; }
      }
      if (!best) return collapse(a);
      var parent = best.parentElement;
      if (parent && !isStop(parent) && !parent.querySelector('article') && textLen(parent) - textLen(best) < 60) best = parent;
      return best;
    }

    function isReelArticle(art) {
      return reelLinksIn(art).length > 0 || !!art.querySelector('video');
    }

    function isSuggestedArticle(art) {
      var head = art.querySelector('header') || art;
      if (SUGGESTED_RE.test(String(head.textContent || '').slice(0, 300))) return true;
      var buttons = head.querySelectorAll('button, [role="button"]');
      for (var i = 0; i < buttons.length; i++) {
        if (FOLLOW_BUTTON_RE.test(String(buttons[i].textContent || '').trim())) return true;
      }
      return false;
    }

    function filterHome() {
      var articles = doc.querySelectorAll('article:not([data-reelfrei-hidden])');
      for (var i = 0; i < articles.length; i++) {
        var art = articles[i];
        var reel = isReelArticle(art);
        var suggested = isSuggestedArticle(art);
        if (reel && (config.hideAllFeedReels || suggested)) hide(art, suggested ? 'feed-suggested-reel' : 'feed-reel');
        else if (suggested && config.hideSuggestedPosts) hide(art, 'feed-suggested-post');
      }
      // Reels-Karussells außerhalb von Beiträgen
      var orphans = reelLinksIn(doc).filter(function (a) { return !a.closest('article,[data-reelfrei-hidden]'); });
      orphans.forEach(function (a) {
        if (a.isConnected && !a.closest('[data-reelfrei-hidden]')) hide(clusterFor(a), 'feed-reel-carousel');
      });
      // Überschriften wie "Vorgeschlagene Reels" mitsamt ihrem Abschnitt
      if (!doc.body) return;
      var walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */, null);
      var n;
      var headings = [];
      while ((n = walker.nextNode())) {
        var txt = n.nodeValue ? n.nodeValue.trim() : '';
        if (txt.length > 0 && txt.length < 40 && REELS_HEADING_RE.test(txt)) headings.push(n.parentElement);
      }
      headings.forEach(function (h) {
        if (!h || h.closest('[data-reelfrei-hidden],nav,article,a')) return;
        var node = h;
        for (var j = 0; j < 6 && node.parentElement && !isStop(node.parentElement); j++) {
          node = node.parentElement;
          if (node.querySelector('article')) break;
          if (reelLinksIn(node).length > 0) { hide(node, 'feed-reel-section'); break; }
        }
      });
    }

    function filterExplore(route) {
      var tiles = doc.querySelectorAll('a[href*="/p/"], a[href*="/reel"], a[href*="/tv/"]');
      for (var i = 0; i < tiles.length; i++) {
        var a = tiles[i];
        if (a.closest('[data-reelfrei-hidden],nav,header')) continue;
        var p = resolvePath(a.getAttribute('href'), true);
        if (p == null) continue;
        var kind = classify(p).kind;
        if (kind === 'reel') hide(collapse(a), 'explore-reel');
        else if (kind === 'post' && config.hideExploreGrid && route.kind === 'explore') hide(collapse(a), 'explore-grid');
      }
    }

    function filterNavigation(route) {
      var isDM = route.kind === 'dm' || route.kind === 'dmThread';
      var links = doc.querySelectorAll('a[href*="/reels"], a[href*="/reel"], a[href="/tv/"]');
      for (var i = 0; i < links.length; i++) {
        var a = links[i];
        if (a.closest('[data-reelfrei-hidden]')) continue;
        var raw = a.getAttribute('href');
        var p = resolvePath(raw, true);
        if (p == null) continue;
        var kind = classify(p).kind;
        if (kind === 'reelsFeed') {
          // In Chats nur die Navigationsleiste anfassen, nie Nachrichteninhalte.
          if (!isDM || raw === '/reels/' || raw === '/reels' || a.closest('nav,[role="navigation"],[role="tablist"]')) hide(collapse(a), 'nav-reels');
        } else if (kind === 'profileReels' && !config.allowProfileReelsTab && !isDM) {
          hide(collapse(a), 'profile-reels-tab');
        }
      }
    }

    function filterPass() {
      if (!doc.body) return;
      var route = classify(win.location.pathname);
      filterNavigation(route);
      if (route.kind === 'home') filterHome();
      else if (route.kind === 'explore' || route.kind === 'search') filterExplore(route);
    }

    var filterScheduled = false;
    function scheduleFilter() {
      if (filterScheduled) return;
      filterScheduled = true;
      win.setTimeout(function () {
        filterScheduled = false;
        try { filterPass(); } catch (e) { post({ type: 'error', message: String(e && e.message || e) }); }
      }, 100);
    }
    api.runFilter = filterPass;

    if (win.MutationObserver) {
      new win.MutationObserver(scheduleFilter).observe(doc, { childList: true, subtree: true });
    }
    doc.addEventListener('DOMContentLoaded', function () {
      if (!doc.getElementById('reelfrei-style')) injectStyle();
      scheduleFilter();
    });

    return api;
  }

  function sessionStore(win) {
    var s = null;
    try { s = win.sessionStorage; s.getItem('x'); } catch (e) { s = null; }
    var mem = {};
    return {
      get: function (k) { try { return s ? s.getItem(k) : (has(mem, k) ? mem[k] : null); } catch (e) { return null; } },
      set: function (k, v) { try { if (s) s.setItem(k, v); else mem[k] = v; } catch (e) { mem[k] = v; } },
      getJSON: function (k) { try { var v = this.get(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
      setJSON: function (k, v) { this.set(k, JSON.stringify(v)); }
    };
  }

  return {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    classify: classify,
    decide: decide,
    isSafeResting: isSafeResting,
    fallbackTarget: fallbackTarget,
    normalizePath: normalizePath,
    install: install
  };
});
