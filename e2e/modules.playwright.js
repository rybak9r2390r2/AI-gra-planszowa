async (page) => {
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  await ctx.route('http://localhost:8765/**', async (route) => {
    let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const log = [];
  const key = async (k) => p.click(`.sheet .key[data-key="${k}"]`);
  const totals = async () => p.evaluate(() => { const a = window.__app; return Object.fromEntries(a.match.players.map((pl) => [pl.name, a.result.totals[pl.id]])); });
  const start = async (game, names, patchClicks = []) => {
    await p.goto('http://localhost:8765/#/');
    await p.click(`[data-game="${game}"]`);
    await p.waitForSelector('[data-testid=start]');
    for (const c of patchClicks) await p.click(c);
    const inputs = p.locator('.player-input input');
    while ((await inputs.count()) < names.length) await p.click('text=+ Dodaj gracza');
    while ((await inputs.count()) > names.length) await p.locator('.player-input button').last().click();
    for (let i = 0; i < names.length; i++) await inputs.nth(i).fill(names[i]);
    await p.click('[data-testid=start]');
    await p.waitForSelector('.page.play');
  };
  const tableMode = async () => { if ((await p.locator('.sheet-table').count()) === 0) await p.click('.seg-switch .seg >> text=Tabela'); };
  const cell = (pl, row) => p.click(`[data-cell="${pl}:${row}"]`);
  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');

    // Wsiąść do Pociągu: kafelki Tap-to-Add, kary sign -1, przełącznik
    await start('ticket-to-ride', ['Ala', 'Bob']);
    await tableMode();
    await cell('Ala', 'routes');
    for (const l of [6, 4, 4, 2]) await p.click(`.sheet .tile[data-len="${l}"]`);
    log.push('TTR badges: ' + (await p.$$eval('.sheet .tile .badge', (els) => els.map((e) => e.parentElement.dataset.len + e.textContent))).join(','));
    await p.click('.sheet .chip >> text=/^2 /');
    await p.click('[data-testid=done]');
    await cell('Ala', 'tickets_failed'); await key('8'); await p.click('[data-testid=done]');
    await cell('Ala', 'longest_route'); await p.click('.sheet .toggle'); await p.click('[data-testid=done]');
    await cell('Bob', 'longest_route'); await p.click('.sheet .toggle'); await p.click('[data-testid=done]');
    log.push('TTR (oczek. Ala 15+7+7-8+10=31, Bob 10): ' + JSON.stringify(await totals()));

    // 7 Cudów: nauka z jokerem, ujemne żetony, bufor dopisany przy „Gotowe”
    await start('7-wonders', ['Ala', 'Bob', 'Cyd']);
    await tableMode();
    await cell('Ala', 'science');
    const inc = async (sym, n) => { for (let i = 0; i < n; i++) await p.click(`.sheet .set-counter:has([data-symbol="${sym}"]) .btn >> text=+`); };
    await inc('Tabliczka', 2); await inc('Cyrkiel', 2); await inc('Koło', 1);
    log.push('7W nauka bez jokera (oczek. 16): ' + (await p.textContent('[data-testid=sheet-points]')));
    await inc('_wild', 1);
    log.push('7W nauka + joker (oczek. 26): ' + (await p.textContent('[data-testid=sheet-points]')));
    await p.click('[data-testid=done]');
    await cell('Bob', 'military'); await key('±'); await key('1'); await p.click('[data-testid=add-entry]'); await key('5'); await p.click('[data-testid=done]');
    log.push('7W (oczek. Ala 26, Bob -1+5=4): ' + JSON.stringify(await totals()));

    // Azul: rundy dynamiczne, mur + podłoga, tor nie schodzi poniżej 0
    await start('azul', ['Ala', 'Bob']);
    await tableMode();
    await cell('Ala', 'rounds');
    await key('5');
    const pen = p.locator('.sheet .ctl:has(.muted:text("Zbite")) .btn');
    await pen.filter({ hasText: /^\+1$/ }).click(); await pen.filter({ hasText: /^\+1$/ }).click();
    log.push('Azul R1 (5 - 2 = 3): ' + (await p.textContent('.sheet .muted.center >> nth=-1')));
    await p.click('[data-testid=add-round]');
    await key('1');
    await pen.filter({ hasText: /^\+5$/ }).click();
    log.push('Azul zakładki: ' + (await p.$$eval('.sheet .round-tabs .seg', (els) => els.map((e) => e.textContent))).join('|'));
    await p.click('[data-testid=done]');
    log.push('Azul (oczek. Ala 3 + (-3) = 0): ' + JSON.stringify(await totals()));

    // Moje Pierwsze Zamki: wariant radio, live_counter, korekty ręczne
    await start('my-first-sandcastles', ['Ala', 'Bob'], ['.radio-group .seg >> text=zaawansowany']);
    log.push('Zamki nakładki: ' + (await p.textContent('.page.play > .muted.small')));
    await p.click('.seg-switch .seg >> text=Krok po kroku');
    await p.click('[data-player="Ala"]');
    for (const b of ['+3', '+2', '+1', '+3']) await p.click(`.sheet .btn.live >> text="${b}"`);
    await p.click('.sheet .btn >> text=Cofnij');
    log.push('Zamki licznik (oczek. 6): ' + (await p.textContent('.sheet [data-testid=display]')));
    await p.click('[data-testid=done]');
    await p.click('button[aria-label="Następna kategoria"]');
    log.push('ostatni krok: ' + (await p.textContent('[data-testid=step-title]')));
    await p.click('[data-player="Bob"]');
    await key('±'); await key('2'); await p.fill('.sheet input[type=text]', 'Kara');
    await p.click('.sheet .btn >> text=Dodaj korektę');
    await key('7'); await p.click('.sheet .btn >> text=Dodaj korektę');
    log.push('korekty: ' + (await p.$$eval('.sheet .chip', (els) => els.map((e) => e.textContent))).join(','));
    await p.click('[data-testid=done]');
    log.push('Zamki (oczek. Ala 6, Bob 5): ' + JSON.stringify(await totals()));

    // Tryb bez spoilerów
    await p.evaluate(() => window.__app.saveSettings({ ...window.__app.settings, no_spoilers: true }));
    log.push('bez spoilerów, pasek sum: ' + (await p.locator('[data-testid=totals]').count()));
    await p.click('.seg-switch .seg >> text=Tabela');
    log.push('bez spoilerów, wiersz sumy w tabeli: ' + (await p.locator('tfoot').count()));
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/03-tabela-bez-spoilerow.png', fullPage: true });
    await p.click('[data-testid=reveal]');
    await p.waitForSelector('[data-testid=podium]');
    log.push('po odsłonięciu: ' + (await p.$$eval('[data-place]', (els) => els.map((e) => e.textContent))).join(' | '));
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
  }
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await ctx.close();
  return log.join('\n');
}
