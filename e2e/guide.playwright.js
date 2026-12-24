// E2E Przewodnika: Twierdza i Zamki, od rozłożenia gry do wyniku, z cofaniem, wznowieniem po przeładowaniu,
// zasadami w okienku oraz sprawdzeniem małych ekranów.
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
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = (n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png` });
  const step = () => p.getAttribute('[data-testid=guide-step]', 'data-step');
  const check = (name, ok) => log.push(`${ok ? 'ok' : 'BŁĄD'}: ${name}`);
  // Każdy krok: brak przewijania w bok i cały pasek przycisków na ekranie, a karta nie znika pod nim.
  const layout = async (id) => {
    for (const [width, height] of [[320, 568], [360, 640], [390, 844]]) {
      await p.setViewportSize({ width, height });
      const r = await p.evaluate(() => {
        const dock = document.querySelector('.g-dock').getBoundingClientRect();
        const card = document.querySelector('.g-card h2').getBoundingClientRect();
        return { wide: document.documentElement.scrollWidth > innerWidth, dock: dock.bottom <= innerHeight + 1 && dock.height < innerHeight * 0.55, title: card.bottom <= dock.top };
      });
      if (r.wide || !r.dock || !r.title) check(`układ ${width}x${height}, krok ${id}: ${JSON.stringify(r)}`, false);
    }
  };
  const go = async (...ids) => {
    for (const id of ids) {
      await p.click(`[data-go=${id}]`);
      if (id !== 'next' && id !== 'machines' && id !== 'win') await p.waitForSelector(`[data-step=${id}]`);
      await layout(id);
    }
  };
  const who = () => p.textContent('[data-testid=guide-player] b');
  const settle = () => p.waitForTimeout(300);
  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-guide=runedar]');
    await shot('40-strona-glowna');
    await p.click('[data-guide=runedar]');
    await p.fill('[aria-label="Imię gracza 1"]', 'Ania');
    await p.fill('[aria-label="Imię gracza 2"]', 'Bartek');
    await settle(); await shot('41-twierdza-start');
    await p.click('[data-testid=guide-start]');
    await p.waitForSelector('[data-step=s_fort]');
    await settle(); await shot('42-twierdza-przygotowanie');
    await go('s_goblins', 's_siege', 's_reserve', 's_upgrades', 's_players', 'machines');
    check('zaczyna Ania, od razu orki', (await who()) === 'Ania' && (await step()) === 'orcs');
    await settle(); await shot('43-twierdza-orki');
    await go('siege');
    await settle(); await shot('44-twierdza-karta');
    await p.click('[data-go=siege_tower]');
    await p.waitForSelector('[data-step=place_tower]');
    check('wieża staje przed Anią', (await step()) === 'place_tower');
    await go('march');
    await settle(); // zapis w IndexedDB jest asynchroniczny
    await p.reload();
    await p.waitForSelector('[data-testid=guide-step]');
    check('po przeładowaniu ten sam krok', (await step()) === 'march');
    await go('orcs', 'dwarves');
    await settle(); await shot('45-twierdza-krasnoludy');
    await p.click('[data-topic="Atak wręcz"]');
    await p.waitForSelector('[data-testid=guide-sheet]');
    await settle(); await shot('46-twierdza-zasada');
    await p.click('[data-testid=guide-sheet-close]');
    await go('refill', 'draw');
    check('przycisk nazywa następną osobę', (await p.textContent('[data-go=next]')).includes('Bartek'));
    await go('next');
    check('teraz Bartek', (await who()) === 'Bartek');
    await p.click('[data-testid=guide-back]');
    check('cofnij wraca do Ani', (await step()) === 'draw' && (await who()) === 'Ania');
    await go('next', 'dwarves', 'refill', 'draw', 'next');
    check('u Ani pyta o wieżę', (await who()) === 'Ania' && (await step()) === 'tower_ask');
    await p.click('[data-testid=guide-end]');
    await p.click('[data-testid=guide-win]');
    for (let i = 0; i < 3; i++) await p.click('[aria-label="Więcej"]');
    check('ocalone złoto 3', (await p.textContent('[data-testid=guide-count]')) === '3');
    await settle(); await shot('47-twierdza-wynik');

    await p.goto('http://localhost:8765/#/guide/sandcastles');
    await p.fill('[aria-label="Imię gracza 1"]', 'Ania');
    await p.fill('[aria-label="Imię gracza 2"]', 'Bartek');
    await settle(); await shot('48-zamki-start');
    await p.click('[data-testid=guide-start]');
    await go('k_village', 'k_crest', 'k_deco');
    await p.click('[data-go=k_skills]');
    await p.waitForSelector('[data-step=roll]');
    await settle(); await shot('49-zamki-rzut');
    await go('choose');
    await settle(); await shot('50-zamki-wybor');
    await go('lift', 'animal', 'animal_in', 'deco', 'store', 'next', 'cart', 'shop');
    await settle(); await shot('51-zamki-sklep');
    await p.click('[data-testid=guide-end]');
    await p.click('[data-testid=guide-last]');
    check('napis o ostatniej rundzie', await p.isVisible('.g-banner'));
    await go('next', 'beetle', 'next', 'beetle', 'next');
    await p.click('[data-winner="1"]');
    await settle(); await shot('52-zamki-kto-wygral');
    await p.click('[data-testid=guide-announce]');
    check('wygrywa Bartek', (await p.textContent('.g-names')) === 'Bartek');
    await settle(); await shot('53-zamki-wynik');
    await p.click('[data-testid=guide-new]');
    await p.waitForSelector('[data-testid=guide-start]');

    await p.goto('http://localhost:8765/#/guide/mycelia');
    await p.fill('[aria-label="Imię gracza 1"]', 'Ania');
    await p.fill('[aria-label="Imię gracza 2"]', 'Bartek');
    await settle(); await shot('54-mycelia-start');
    await p.click('[data-testid=guide-start]');
    await go('m_market', 'm_player', 'm_drops');
    await settle(); await shot('55-mycelia-krople');
    await p.click('[data-go=m_ghost]');
    await p.waitForSelector('[data-step=play]');
    await layout('play'); await settle(); await shot('56-mycelia-karty');
    await go('tidy');
    await settle(); await shot('57-mycelia-swiatynia');
    await go('rotate');
    await settle(); await shot('58-mycelia-obrot');
    await go('draw', 'next');
    check('Mycelia: teraz Bartek', (await who()) === 'Bartek');
    await p.click('[data-testid=guide-end]');
    await p.click('[data-testid=guide-last]');
    await go('tidy', 'draw', 'next');
    await p.click('[data-winner="0"]');
    await p.click('[data-testid=guide-announce]');
    await p.click('[data-testid=guide-new]');
    await p.click('[aria-label="Usuń gracza 2"]');
    await p.click('[data-choice="2"]');
    await p.click('[data-testid=guide-skip-setup]');
    await p.waitForSelector('[data-step=play]');
    await go('tidy', 'draw', 'ghost');
    await settle(); await shot('59-mycelia-gwidyon');
    await p.click('[data-testid=guide-end]');
    await p.click('[data-winner="1"]');
    await p.click('[data-testid=guide-announce]');
    check('solo: wygrywa Gwidyon', (await p.textContent('.g-names')) === 'Gwidyon');
    await settle(); await shot('60-mycelia-wynik');

    await p.goto('http://localhost:8765/#/guide/train');
    await p.fill('[aria-label="Imię gracza 1"]', 'Ania');
    await p.fill('[aria-label="Imię gracza 2"]', 'Bartek');
    await p.click('[data-choice="2"]');
    await settle(); await shot('61-pociag-start');
    await p.click('[data-testid=guide-start]');
    await go('t_cards', 't_tickets', 'choose');
    await settle(); await shot('62-pociag-wybor');
    await go('cards');
    await settle(); await shot('63-pociag-karty');
    await go('next', 'route');
    await settle(); await shot('64-pociag-trasa');
    await p.click('[data-go=last]');
    check('ostatnie tury', (await p.textContent('.g-banner')) === 'Ostatnie tury!');
    await go('tickets', 'next', 'station');
    await p.click('[data-go=next]');
    await settle(); await shot('65-pociag-koniec');
    await p.click('[data-testid=guide-score]');
    await p.waitForFunction(() => location.hash === '#/new/ticket-to-ride-europe');
    await p.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value === 'Bartek'));
    check('kalkulator zna graczy', true);
    await settle(); await shot('71-pociag-kalkulator');

    await p.goto('http://localhost:8765/#/guide/critter');
    await p.fill('[aria-label="Imię gracza 1"]', 'Ania');
    await p.fill('[aria-label="Imię gracza 2"]', 'Bartek');
    await p.click('[data-testid=guide-start]');
    await go('c_cards', 'c_places', 'c_player');
    await p.click('[data-go=c_rest]');
    await p.waitForSelector('[data-step=start]');
    await layout('start'); await settle(); await shot('66-rewolucje-dostawa');
    for (let r = 1; r <= 7; r++) {
      await p.click('[data-go=plan]');
      if (r === 2) { await settle(); await shot('67-rewolucje-plan'); await layout('plan'); }
      await p.click('[data-go=run]');
      await p.click('[data-go=shop]');
      if (r === 1) { await settle(); await shot('68-rewolucje-zakupy'); await layout('shop'); }
      while (await p.locator('[data-go=shop]').count()) await p.click('[data-go=shop]');
      await p.click('[data-go=close]');
      if (r === 3 || r === 6) {
        await p.click('[data-go=dishes]');
        if (r === 3) { await settle(); await shot('69-rewolucje-wyzwania'); await layout('dishes'); }
        await p.click('[data-go=fridge]');
      }
      if (r < 7) await p.click('[data-go=next]');
    }
    await go('critic');
    await p.click('[data-go=end]');
    await settle(); await shot('70-rewolucje-koniec');
    await p.click('[data-testid=guide-score]');
    await p.waitForFunction(() => location.hash === '#/new/critter-kitchen');
    check('Rewolucje: 7 rund i kalkulator', true);
  } catch (e) { errors.push('SCENARIUSZ: ' + e.message.split('\n')[0]); }
  await ctx.close();
  return { log, errors };
}
