// E2E publikacji: aplikacja serwowana z podkatalogu /AI-gra-planszowa/ (jak GitHub Pages).
// Każde żądanie spoza podkatalogu kończy się 404 i jest raportowane.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const BASE = 'http://localhost:8765/AI-gra-planszowa/';
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  const outside = [];
  let offline = false;
  await ctx.route('http://localhost:8765/**', async (route) => {
    const url = route.request().url();
    if (offline) return route.abort('internetdisconnected');
    if (!url.startsWith(BASE)) {
      outside.push(url);
      return route.fulfill({ status: 404, body: 'poza podkatalogiem' });
    }
    let path = url.slice(BASE.length - 1).split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const log = [];
  try {
    await p.goto(BASE);
    await p.waitForSelector('[data-game]');
    await p.waitForFunction(() => window.__app?.ui.offlineReady, null, { timeout: 15000 });
    const info = await p.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const link = document.querySelector('link[rel=manifest]').href;
      const manifest = await (await fetch(link)).json();
      const icon = await fetch(new URL(manifest.icons[0].src, link));
      const cache = await caches.open((await caches.keys())[0]);
      return {
        scope: reg.scope,
        script: reg.active.scriptURL,
        manifestUrl: link,
        start: new URL(manifest.start_url, link).href,
        scopeM: new URL(manifest.scope, link).href,
        icon: icon.status,
        cached: (await cache.keys()).length,
        cachedOutside: (await cache.keys()).filter((r) => !r.url.startsWith(location.origin + '/AI-gra-planszowa/')).length,
      };
    });
    log.push(`SW scope: ${info.scope} | skrypt: ${info.script.replace('http://localhost:8765', '')}`);
    log.push(`manifest: start_url → ${info.start.replace('http://localhost:8765', '')}, scope → ${info.scopeM.replace('http://localhost:8765', '')}, ikona HTTP ${info.icon}`);
    log.push(`precache: ${info.cached} plików, spoza podkatalogu: ${info.cachedOutside}`);

    // Partia, link udostępniania z poprawną ścieżką, potem tryb offline.
    await p.click('[data-game="azul"]');
    const inputs = p.locator('.player-input input');
    await inputs.nth(0).fill('Ala'); await inputs.nth(1).fill('Bob');
    await p.click('[data-testid=start]');
    await p.waitForSelector('.page.play');
    log.push('adres partii: ' + p.url().replace('http://localhost:8765', '').replace(/match_[^/]+$/, 'match_…'));
    await p.goto(BASE + '#/share/azul');
    await p.waitForSelector('[data-testid=qr] svg');
    const link = await p.inputValue('[data-testid=share-link]');
    log.push('link udostępniania zaczyna się od: ' + link.slice(0, link.indexOf('#import=') + 9));

    offline = true;
    await p.goto(BASE + '#/');
    await p.waitForSelector('[data-game]');
    log.push('offline: biblioteka ' + (await p.locator('[data-game]').count()) + ' gier, trwające partie: ' + (await p.locator('[data-testid=resume]').count()));
    await p.click('[data-testid=resume]');
    await p.waitForSelector('.page.play');
    log.push('offline: wznowienie partii OK');
    await p.goto(link);
    await p.waitForSelector('[data-testid=do-import]');
    log.push('offline: otwarcie linku importu → ' + p.url().replace('http://localhost:8765', ''));
    offline = false;
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/99-blad-pages.png', fullPage: true });
  }
  log.push('żądania spoza podkatalogu: ' + JSON.stringify(outside));
  log.push('błędy konsoli: ' + JSON.stringify(errors.filter((e) => !/internetdisconnected|Failed to load resource/.test(e))));
  await ctx.close();
  return log.join('\n');
}
