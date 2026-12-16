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
  const shot = (n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png` });
  const key = async (k) => p.click(`.sheet .key[data-key="${k}"]`);
  const setPlayers = async (names) => {
    const inputs = p.locator('.player-input input');
    while ((await inputs.count()) < names.length) await p.click('text=+ Dodaj gracza');
    while ((await inputs.count()) > names.length) await p.locator('.player-input button').last().click();
    for (let i = 0; i < names.length; i++) await inputs.nth(i).fill(names[i]);
  };
  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');
    await shot('01-biblioteka');

    // Zwierzęce Rewolucje: 7 graczy bez dodatku = błąd, z Jadłowózkami OK
    await p.click('[data-game="critter-kitchen"]');
    await p.waitForSelector('[data-testid=start]');
    log.push('ZR przycisk "Dodaj" zablokowany przy 5: ' + (await (async () => { await setPlayers(['A','B','C','D','E']); return p.locator('text=+ Dodaj gracza').isDisabled(); })()));
    await p.check('[data-patch="critter-kitchen-exp-food-trucks"]');
    await setPlayers(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    await p.click('[data-testid=start]');
    await p.waitForSelector('.page.play');
    log.push('ZR 7 graczy z dodatkiem, liczba kroków: ' + (await p.textContent('.step-title .muted.small')));
    await p.click('[data-player="A"]');
    await key('4'); await p.click('[data-testid=add-entry]'); await key('2');
    log.push('ZR wyzwania (zakładki): ' + (await p.$$eval('.sheet .round-tabs .seg', (els) => els.map((e) => e.textContent))).join('|'));
    await shot('02-krok-po-kroku-panel');
    await p.click('[data-testid=done]');
    log.push('ZR A po wyzwaniach (oczek. 6): ' + (await p.evaluate(() => { const a = window.__app; return a.result.totals[a.match.players[0].id]; })));

    // Kaskadia solo x2: rekord osobisty
    for (const [run, bear] of [[1, 60], [2, 75]]) {
      await p.goto('http://localhost:8765/#/');
      await p.click('[data-game="cascadia"]');
      await p.waitForSelector('[data-testid=start]');
      await p.check('[data-patch="cascadia-solo"]');
      await setPlayers(['Ja']);
      await p.click('[data-testid=start]');
      await p.waitForSelector('.page.play');
      await p.click('[data-player="Ja"]');
      for (const d of String(bear)) await key(d);
      await p.click('[data-testid=done]');
      // Góry: 8 kafelków -> 8 + 2 = 10
      for (let i = 0; i < 5; i++) await p.click('button[aria-label="Następna kategoria"]');
      log.push(`solo#${run} krok: ` + (await p.textContent('[data-testid=step-title]')));
      await p.click('[data-player="Ja"]');
      await p.click('.sheet .stepper .btn >> text=+5'); await p.click('.sheet .stepper .btn >> text=+1'); await p.click('.sheet .stepper .btn >> text=+1'); await p.click('.sheet .stepper .btn >> text=+1');
      log.push(`solo#${run} góry 8: ` + (await p.textContent('[data-testid=sheet-points]')) + ' / ' + (await p.textContent('.sheet .muted.center')));
      await p.click('[data-testid=done]');
      await p.click('[data-testid=reveal]');
      await p.waitForSelector('[data-testid=solo]');
      log.push(`solo#${run} panel: ` + (await p.textContent('[data-testid=solo]')));
      if (run === 2) await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/05-solo.png', fullPage: true });
      await p.click('[data-testid=finish]');
      await p.waitForSelector('text=Zagraj ponownie');
    }
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
  }
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await ctx.close();
  return log.join('\n');
}
