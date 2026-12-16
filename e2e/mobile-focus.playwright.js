// E2E poprawek mobilnych: komunikaty i zdarzenia w tle nie przerysowują widoku, gdy gracz pisze
// (fokus i klawiatura zostają), siatka bezpieczeństwa przy wymuszonym przerysowaniu, tekst mowy
// na żywo bez przerysowania, ikony PNG dla iOS.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.route('http://localhost:8765/**', async (route) => {
    let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  await ctx.addInitScript(() => {
    class FakeRecognition {
      start() { window.__rec = this; }
      stop() { this.onend && this.onend(); }
      abort() { this.onend && this.onend(); }
    }
    window.SpeechRecognition = FakeRecognition;
    window.__interim = (t) => window.__rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: false })] });
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const log = [];
  // Znacznik na węźle DOM: jeśli węzeł przetrwa, widok nie został przerysowany.
  const mark = (sel) => p.evaluate((s) => { document.querySelector(s).__mark = 1; }, sel);
  const state = (sel) => p.evaluate((s) => {
    const el = document.querySelector(s);
    const a = document.activeElement;
    return { sameNode: !!el && el.__mark === 1, focused: a === el || (a && a.matches && a.matches(s)), value: a && 'value' in a ? a.value : null, caret: a && a.selectionStart };
  }, sel);
  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');
    await p.waitForFunction(() => window.__app?.ui.offlineReady, null, { timeout: 15000 });

    // --- 1. Nowa partia: pisanie imienia + komunikat, który znika po 3,5 s ---
    await p.click('[data-game="azul"]');
    const name = '.player-input input[aria-label="Imię gracza 1"]';
    await p.click(name);
    await p.keyboard.type('Ale');
    await mark(name);
    await p.evaluate(() => window.__app.toast('Komunikat testowy'));
    await p.waitForSelector('#toast-root [data-testid=toast]');
    await p.waitForSelector('#toast-root [data-testid=toast]', { state: 'detached', timeout: 6000 });
    log.push('1. toast pojawił się i zniknął w trakcie pisania: ' + JSON.stringify(await state(name)));
    log.push('   toast jest poza #app: ' + (await p.evaluate(() => !document.getElementById('app').contains(document.getElementById('toast-root')))));

    // --- 2. Zdarzenie w tle (np. nowa wersja) czeka na opuszczenie pola ---
    await p.evaluate(() => { window.__app.ui.updateReady = true; window.__app.renderWhenIdle(); });
    await p.keyboard.type('ksandra');
    log.push('2. odświeżenie w tle odłożone: ' + JSON.stringify(await state(name)) + ', przycisk Aktualizuj: ' + (await p.locator('header button:text("Aktualizuj")').count()));
    await p.keyboard.press('Tab');
    await p.waitForSelector('header button:text("Aktualizuj")');
    log.push('   po opuszczeniu pola: odświeżone, przycisk Aktualizuj: ' + (await p.locator('header button:text("Aktualizuj")').count()) + ', imię: ' + (await p.inputValue(name)));
    await p.evaluate(() => { window.__app.ui.updateReady = false; window.__app.render(); });

    // --- 3. Siatka bezpieczeństwa: wymuszone przerysowanie w trakcie pisania ---
    const name2 = '.player-input input[aria-label="Imię gracza 2"]';
    await p.click(name2);
    await p.keyboard.type('Bartek');
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('ArrowLeft');
    await mark(name2);
    await p.evaluate(() => window.__app.render());
    log.push('3. wymuszone przerysowanie: ' + JSON.stringify(await state(name2)) + ' (nowy węzeł, ale fokus i kursor wróciły)');
    await p.keyboard.type('X');
    log.push('   dalsze pisanie trafia w kursor: ' + (await p.inputValue(name2)));

    // --- 4. Ekran Weryfikacji: niezatwierdzony tekst + komunikat ---
    await p.goto('http://localhost:8765/#/edit/game/azul');
    const title = '[data-testid=meta-title]';
    await p.waitForSelector(title);
    await p.click(title);
    await p.keyboard.press('End');
    await p.keyboard.type(' (dom');
    await mark(title);
    await p.evaluate(() => window.__app.toast('Zastosowano JSON.'));
    await p.waitForSelector('#toast-root [data-testid=toast]', { state: 'detached', timeout: 6000 });
    log.push('4. weryfikacja, niezatwierdzony tekst: ' + JSON.stringify(await state(title)));

    // --- 5. Dyktowanie: tekst na żywo bez przerysowania ---
    await p.goto('http://localhost:8765/#/new/azul');
    await p.waitForSelector('[data-testid=start]');
    await p.fill('.player-input input >> nth=0', 'Ala');
    await p.fill('.player-input input >> nth=1', 'Bob');
    await p.click('[data-testid=start]');
    await p.waitForSelector('[data-testid=mic]');
    await p.click('[data-testid=mic]');
    await p.waitForSelector('[data-voice-live]');
    await mark('main.page');
    for (const t of ['Ala', 'Ala pełne', 'Ala pełne rzędy dwa']) await p.evaluate((x) => window.__interim(x), t);
    const live = await p.evaluate(() => ({ text: document.querySelector('[data-voice-live]').textContent, sameView: document.querySelector('main.page').__mark === 1 }));
    log.push('5. mowa na żywo: ' + JSON.stringify(live));

    // --- 6. Ikony ---
    const icons = await p.evaluate(async () => {
      const apple = document.querySelector('link[rel="apple-touch-icon"]');
      const img = new Image();
      img.src = apple.href;
      await img.decode();
      const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
      const sizes = [];
      for (const i of m.icons.filter((x) => x.type === 'image/png')) {
        const im = new Image();
        im.src = new URL(i.src, location.href).href;
        await im.decode();
        sizes.push(`${i.purpose}:${im.naturalWidth}`);
      }
      return { apple: `${apple.getAttribute('href')} ${img.naturalWidth}×${img.naturalHeight}`, manifest: sizes.join(', ') };
    });
    log.push('6. ikony: apple-touch-icon ' + icons.apple + ' | manifest PNG ' + icons.manifest);
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/99-blad-mobile.png', fullPage: true });
  }
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await ctx.close();
  return log.join('\n');
}
