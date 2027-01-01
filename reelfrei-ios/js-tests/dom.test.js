// Browser-Tests des ReelGuards gegen eine selbst gebaute Mock-Seite (Chromium via Playwright).
// Das Skript wird wie in der App per "init script" vor allen Seitenskripten injiziert.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { chromium = null; }

const GUARD = fs.readFileSync(path.join(__dirname, '..', 'GuardScript', 'reelguard.js'), 'utf8');
const MOCK = fs.readFileSync(path.join(__dirname, 'fixtures', 'mock.html'), 'utf8');

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(MOCK); // jede URL liefert dieselbe Seite, wie bei einer SPA
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function openPage(browser, base, startPath, config = {}) {
  const context = await browser.newContext();
  const cfg = Object.assign({ allowAnyHost: true }, config);
  await context.addInitScript(`window.__REELFREI_CONFIG = ${JSON.stringify(cfg)};\n${GUARD}`);
  const page = await context.newPage();
  await page.goto(base + startPath);
  await page.waitForTimeout(300); // Filter läuft gedrosselt
  return { page, context };
}

const hidden = (page, sel) => page.$eval(sel, (el) => !!el.closest('[data-reelfrei-hidden]') || getComputedStyle(el).display === 'none');
const pathname = (page) => page.evaluate(() => location.pathname);

test('ReelGuard im Browser', { skip: !chromium && 'playwright nicht verfügbar' }, async (t) => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    await t.test('Home: Reels-Tab weg, vorgeschlagene Reels weg, Fotos & gefolgte Reels bleiben', async () => {
      const { page, context } = await openPage(browser, base, '/');
      assert.equal(await hidden(page, '#nav-reels'), true, 'Reels-Tab');
      assert.equal(await page.$eval('#nav-reels-item', (el) => el.hasAttribute('data-reelfrei-hidden')), true, 'Wrapper des Tabs');
      assert.equal(await hidden(page, '#nav-home'), false);
      assert.equal(await hidden(page, '#post-photo'), false);
      assert.equal(await hidden(page, '#post-followed-reel'), false, 'gefolgtes Reel bleibt (Standard)');
      assert.equal(await hidden(page, '#post-suggested-reel'), true, 'vorgeschlagenes Reel');
      assert.equal(await hidden(page, '#post-suggested-photo'), false, 'vorgeschlagenes Foto bleibt (Standard)');
      assert.equal(await hidden(page, '#carousel'), true, 'Reels-Karussell');
      assert.equal(await page.$eval('#carousel-wrap', (el) => el.hasAttribute('data-reelfrei-hidden')), true, 'Karussell samt Überschrift');
      assert.equal(await hidden(page, '#stories a'), false, 'Stories bleiben');
      await context.close();
    });

    await t.test('Strenger Modus blendet alle Feed-Reels und vorgeschlagene Beiträge aus', async () => {
      const { page, context } = await openPage(browser, base, '/', { hideAllFeedReels: true, hideSuggestedPosts: true });
      assert.equal(await hidden(page, '#post-followed-reel'), true);
      assert.equal(await hidden(page, '#post-suggested-photo'), true);
      assert.equal(await hidden(page, '#post-photo'), false);
      await context.close();
    });

    await t.test('Direktaufruf von /reels/ wird auf Home umgeleitet', async () => {
      const { page, context } = await openPage(browser, base, '/reels/');
      await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 3000 });
      assert.equal(await pathname(page), '/');
      await context.close();
    });

    await t.test('Programmatischer Wechsel zum Reels-Feed (pushState) wird rückgängig gemacht', async () => {
      const { page, context } = await openPage(browser, base, '/explore/');
      await page.evaluate(() => history.pushState({}, '', '/reels/'));
      await page.waitForFunction(() => location.pathname === '/explore/', null, { timeout: 3000 });
      assert.equal(await page.evaluate(() => window.__reelfrei.stats.lastReason), 'reels-feed');
      await context.close();
    });

    await t.test('Klick auf Reel im Profil wird abgefangen, Seite bleibt', async () => {
      const { page, context } = await openPage(browser, base, '/ben.k/');
      await page.evaluate(() => document.getElementById('link-profile-reel').click());
      await page.waitForTimeout(150);
      assert.equal(await pathname(page), '/ben.k/');
      assert.equal(await page.evaluate(() => window.__reelfrei.stats.blockedClicks), 1);
      assert.equal(await hidden(page, '#link-profile-tab'), true, 'Reels-Tab im Profil');
      await context.close();
    });

    await t.test('Reel aus DM öffnet normal; Weiterwischen führt zurück in den Chat', async () => {
      const { page, context } = await openPage(browser, base, '/direct/t/42/');
      await page.evaluate(() => document.getElementById('link-dm-reel').click());
      await page.waitForTimeout(150);
      assert.equal(await pathname(page), '/reel/FromDM00001/', 'Reel ist offen');
      const grants = await page.evaluate(() => window.__reelfrei.grants());
      assert.equal(grants.FromDM00001.returnTo, '/direct/t/42/');
      // Instagram-Reel-Viewer ersetzt beim Wischen die URL:
      await page.evaluate(() => history.replaceState({}, '', '/reels/NextReel001/'));
      await page.waitForFunction(() => location.pathname === '/direct/t/42/', null, { timeout: 3000 });
      assert.equal(await pathname(page), '/direct/t/42/');
      await context.close();
    });

    await t.test('Freigabe übersteht Neuladen; fremdes Reel per Vollnavigation bleibt gesperrt', async () => {
      const { page, context } = await openPage(browser, base, '/direct/t/7/');
      await page.evaluate(() => document.getElementById('link-dm-reel').click());
      await page.waitForTimeout(100);
      await page.reload();
      await page.waitForTimeout(200);
      assert.equal(await pathname(page), '/reel/FromDM00001/', 'nach Reload weiter erlaubt');
      await page.goto(base + '/reel/Unbekannt01/');
      await page.waitForFunction(() => location.pathname === '/direct/t/7/', null, { timeout: 3000 });
      await context.close();
    });

    await t.test('Vorwärts-Wischgeste zurück in den Reels-Feed wird abgefangen', async () => {
      const { page, context } = await openPage(browser, base, '/explore/');
      await page.evaluate(() => history.pushState({}, '', '/reels/'));
      await page.waitForFunction(() => location.pathname === '/explore/', null, { timeout: 3000 });
      // Der blockierte Eintrag liegt jetzt "vorne" in der History – Vorwärts-Geste:
      await page.evaluate(() => history.forward());
      await page.waitForTimeout(100);
      await page.waitForFunction(() => location.pathname === '/explore/', null, { timeout: 3000 });
      await page.waitForTimeout(600); // auch nach dem Sicherheitsnetz (Polling) nicht im Feed
      assert.equal(await pathname(page), '/explore/');
      await context.close();
    });

    await t.test('Zurück aus dem DM-Reel in den Chat und wieder vor bleibt erlaubt', async () => {
      const { page, context } = await openPage(browser, base, '/direct/t/9/');
      await page.evaluate(() => document.getElementById('link-dm-reel').click());
      await page.waitForTimeout(100);
      await page.evaluate(() => history.back());
      await page.waitForFunction(() => location.pathname === '/direct/t/9/', null, { timeout: 3000 });
      await page.evaluate(() => history.forward());
      await page.waitForFunction(() => location.pathname === '/reel/FromDM00001/', null, { timeout: 3000 });
      assert.equal(await page.evaluate(() => window.__reelfrei.stats.blockedNavigations), 0);
      await context.close();
    });
  } finally {
    await browser.close();
    server.close();
  }
});
