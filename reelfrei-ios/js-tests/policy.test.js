// Unit-Tests der Routen-Policy (ohne Browser).  Start: node --test js-tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const guard = require(path.join(__dirname, '..', 'GuardScript', 'reelguard.js'));
const { classify, decide, fallbackTarget } = guard;

test('classify erkennt Seitenarten', () => {
  assert.equal(classify('/').kind, 'home');
  assert.equal(classify('/reels/').kind, 'reelsFeed');
  assert.equal(classify('/reels').kind, 'reelsFeed');
  assert.equal(classify('/reels/audio/123456789/').kind, 'reelsFeed');
  assert.equal(classify('/reel/').kind, 'reelsFeed');
  assert.deepEqual(classify('/reel/C1aBcD2eFgH/'), { kind: 'reel', code: 'C1aBcD2eFgH' });
  assert.deepEqual(classify('/reels/C1aBcD2eFgH/'), { kind: 'reel', code: 'C1aBcD2eFgH' });
  assert.deepEqual(classify('/anna.m/reel/C1aBcD2eFgH/'), { kind: 'reel', code: 'C1aBcD2eFgH', user: 'anna.m' });
  assert.equal(classify('/reel/C1aBcD2eFgH/comments/').code, 'C1aBcD2eFgH');
  assert.equal(classify('/direct/inbox/').kind, 'dm');
  assert.deepEqual(classify('/direct/t/340282366841710300/'), { kind: 'dmThread', thread: '340282366841710300' });
  assert.equal(classify('/explore/').kind, 'explore');
  assert.equal(classify('/explore/search/').kind, 'search');
  assert.equal(classify('/stories/anna.m/3141592653/').kind, 'stories');
  assert.equal(classify('/p/Cx9pQr7sTuV/').kind, 'post');
  assert.equal(classify('/anna.m/').kind, 'profile');
  assert.equal(classify('/anna.m/reels/').kind, 'profileReels');
  assert.equal(classify('/accounts/activity/').kind, 'other');
});

test('Reels-Feed ist immer blockiert, egal woher', () => {
  for (const from of [null, '/', '/direct/t/1/', '/explore/', '/anna.m/', '/reel/C1aBcD2eFgH/']) {
    assert.equal(decide(from, '/reels/', {}, {}).allow, false, `von ${from}`);
    assert.equal(decide(from, '/reels/audio/99999999/', {}, {}).allow, false);
  }
});

test('Reel aus einer Direktnachricht wird freigegeben und an den Chat gebunden', () => {
  const d = decide('/direct/t/42/', '/reel/C1aBcD2eFgH/', {}, {});
  assert.equal(d.allow, true);
  assert.deepEqual(d.grant, { code: 'C1aBcD2eFgH', returnTo: '/direct/t/42/', source: 'dm' });
});

test('Einmal freigegebenes Reel bleibt für Kommentare/replaceState erlaubt', () => {
  const grants = { C1aBcD2eFgH: { returnTo: '/direct/t/42/', source: 'dm' } };
  assert.equal(decide('/reel/C1aBcD2eFgH/', '/reel/C1aBcD2eFgH/comments/', grants, {}).allow, true);
  assert.equal(decide('/direct/t/42/', '/reel/C1aBcD2eFgH/', grants, {}).allow, true);
});

test('Weiterwischen zu einem anderen Reel wird blockiert und führt zurück in den Chat', () => {
  const grants = { C1aBcD2eFgH: { returnTo: '/direct/t/42/', source: 'dm' } };
  const d = decide('/reel/C1aBcD2eFgH/', '/reels/ZzZzZzZzZzZ/', grants, {});
  assert.equal(d.allow, false);
  assert.equal(d.reason, 'reel-to-reel');
  assert.equal(fallbackTarget('/reel/C1aBcD2eFgH/', grants, {}), '/direct/t/42/');
});

test('Reels aus Feed, Profil, Explore, Stories oder Direktaufruf sind standardmäßig blockiert', () => {
  for (const from of [null, '/', '/anna.m/', '/explore/', '/explore/search/', '/stories/anna.m/1/', '/p/Cx9pQr7sTuV/']) {
    const d = decide(from, '/reel/C1aBcD2eFgH/', {}, {});
    assert.equal(d.allow, false, `von ${from}`);
  }
});

test('Option: einzelne Reels außerhalb von DMs – aber nie Reel zu Reel', () => {
  const cfg = { allowSingleReelsOutsideDM: true };
  const d = decide('/anna.m/', '/anna.m/reel/C1aBcD2eFgH/', {}, cfg);
  assert.equal(d.allow, true);
  assert.equal(d.grant.source, 'other');
  const grants = { C1aBcD2eFgH: d.grant };
  assert.equal(decide('/anna.m/reel/C1aBcD2eFgH/', '/reel/QqQqQqQqQqQ/', grants, cfg).allow, false);
  assert.equal(decide(null, '/reel/QqQqQqQqQqQ/', {}, cfg).allow, false, 'Direktaufruf ohne Herkunft');
});

test('Reels-Tab in Profilen: standardmäßig blockiert, per Option erlaubt', () => {
  assert.equal(decide('/anna.m/', '/anna.m/reels/', {}, {}).allow, false);
  assert.equal(decide('/anna.m/', '/anna.m/reels/', {}, { allowProfileReelsTab: true }).allow, true);
});

test('Normale Bereiche bleiben erlaubt', () => {
  for (const to of ['/', '/direct/inbox/', '/direct/t/42/', '/explore/', '/explore/search/', '/anna.m/',
    '/p/Cx9pQr7sTuV/', '/stories/anna.m/1/', '/accounts/activity/', '/accounts/edit/']) {
    assert.equal(decide('/', to, {}, {}).allow, true, to);
  }
});

test('fallbackTarget landet nie auf einer blockierten Seite', () => {
  assert.equal(fallbackTarget(null, {}, {}), '/');
  assert.equal(fallbackTarget('/reels/', {}, {}), '/');
  assert.equal(fallbackTarget('/reel/C1aBcD2eFgH/', {}, {}), '/');
  assert.equal(fallbackTarget('/anna.m', {}, {}), '/anna.m/');
});
