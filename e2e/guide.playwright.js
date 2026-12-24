// E2E Przewodnika (#/guide/runedar): przygotowanie, pełna tura, cofanie, wznowienie po przeładowaniu,
// koniec gry, tryb solo oraz brak przewijania w bok na wąskich telefonach.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const browser = page.context().browser();
  const log = [];
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ctx.route('http://localhost:8765/**', async (route) => {
    let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = (n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png` });
  const step = () => p.getAttribute('[data-testid=guide-step]', 'data-step');
  const check = (name, ok) => log.push(`${ok ? 'ok' : 'BŁĄD'}: ${name}`);
  const go = async (...ids) => {
    for (const id of ids) {
      await p.click(`[data-go=${id}]`);
      if (id !== 'next') await p.waitForSelector(`[data-step=${id}]`);
      for (const width of [320, 390]) {
        await p.setViewportSize({ width, height: 844 });
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) check(`szerokość ${width}, krok ${id}`, false);
      }
      const last = await p.locator('.guide-options .btn').last().boundingBox();
      const bar = await p.locator('.sticky-actions').boundingBox();
      if (last.y + last.height > bar.y + 10) check(`przyciski kroku ${id} widoczne bez przewijania`, false);
    }
  };
  try {
    await p.goto('http://localhost:8765/');
    await p.click('[data-guide=runedar]');
    await p.fill('[aria-label="Imię gracza 1"]', 'Ania');
    await p.fill('[aria-label="Imię gracza 2"]', 'Bartek');
    await shot('40-przewodnik-start');
    await p.click('[data-testid=guide-start]');
    await p.waitForSelector('[data-step=s_fort]');
    await shot('41-przewodnik-przygotowanie');
    await go('s_goblins', 's_siege', 's_reserve', 's_upgrades', 's_players', 'machines');
    await shot('42-przewodnik-tura');
    check('zaczyna Ania', (await p.textContent('[data-testid=guide-player]')) === 'Tura: Ania');
    await go('catapult', 'machines', 'orcs', 'siege', 'siege_orcs', 'arrow', 'march');
    await shot('43-przewodnik-orki');
    await p.reload();
    await p.waitForSelector('[data-testid=guide-step]');
    check('po przeładowaniu ten sam krok', (await step()) === 'march');
    await go('orcs_again', 'dwarves');
    await p.click('summary:has-text("Atak wręcz")');
    await shot('44-przewodnik-krasnoludy');
    await go('tunnel', 'dwarves', 'refill', 'upgrades', 'draw');
    check('przycisk nazywa następną osobę', (await p.textContent('[data-go=next]')).includes('Bartek'));
    await go('next');
    check('teraz Bartek', (await p.textContent('[data-testid=guide-player]')) === 'Tura: Bartek');
    await p.click('[data-testid=guide-back]');
    check('cofnij wraca do Ani', (await step()) === 'draw' && (await p.textContent('[data-testid=guide-player]')) === 'Tura: Ania');
    await p.click('[data-testid=guide-end]');
    await shot('45-przewodnik-koniec');
    await p.click('[data-testid=guide-back]');
    check('gramy dalej', (await step()) === 'draw');
    await p.click('[data-testid=guide-end]');
    await p.click('[data-testid=guide-win]');
    for (let i = 0; i < 3; i++) await p.click('[aria-label="Więcej"]');
    check('ocalone złoto 3', (await p.textContent('[data-testid=guide-count]')) === '3');
    await shot('46-przewodnik-wynik');
    await p.click('[data-testid=guide-new]');
    await p.click('[aria-label="Usuń gracza 2"]');
    await p.click('[data-testid=guide-skip-setup]');
    await go('raise', 'orcs');
    check('solo: licznik tur', (await p.textContent('[data-testid=guide-player]')) === 'Tura 1');
    await p.click('a[aria-label="Wstecz"]');
    await p.waitForSelector('[data-guide=runedar]');
    await shot('47-strona-glowna');
  } catch (e) { errors.push('SCENARIUSZ: ' + e.message.split('\n')[0]); }
  await ctx.close();
  return { log, errors };
}
