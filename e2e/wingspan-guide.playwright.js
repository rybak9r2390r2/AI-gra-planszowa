// E2E Na Skrzydłach: plansza w telefonie. Cała partia 4 osób z Oceanią (104 tury), liczenie dotknięć,
// moce, plansze innych osób, poprawianie, przeładowanie i gotowe punkty w kalkulatorze.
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
  const check = (name, ok) => log.push(`${ok ? 'ok' : 'BŁĄD'}: ${name}`);
  // Każdy krok: brak przewijania w bok i cały pasek przycisków na ekranie, a karta nie znika pod nim.
  const layout = async (id) => {
    for (const [width, height] of [[320, 568], [360, 640], [390, 844]]) {
      await p.setViewportSize({ width, height });
      const r = await p.evaluate(() => {
        const dock = document.querySelector('.g-dock').getBoundingClientRect();
        const card = document.querySelector('.g-card h2, .g-ask h2').getBoundingClientRect();
        return { wide: document.documentElement.scrollWidth > innerWidth, dock: dock.bottom <= innerHeight + 1 && dock.height < innerHeight * 0.55, title: card.bottom <= dock.top };
      });
      if (r.wide || !r.dock || !r.title) check(`układ ${width}x${height}, krok ${id}: ${JSON.stringify(r)}`, false);
    }
  };
  const step = (id) => p.waitForSelector(`[data-step=${id}]`);
  let taps = 0;
  const tap = async (sel) => { taps++; await p.click(sel); };
  /** Zagranie ptaka: siedlisko, pióra, kolor mocy. */
  const bird = async (home, points, power) => {
    await tap('[data-go=bird]');
    await tap(`[data-tone=${home}]`);
    await tap(`[data-num="${points}"]`);
    await tap(`.pad button:has-text("${power}")`);
    if (power === 'Biała') await tap('[data-go=next]');
  };
  const visit = async (home) => { await tap(`[data-go=${home}]`); await tap('[data-go=next]'); };
  const settle = () => p.waitForTimeout(300);
  try {
    await p.goto('http://localhost:8765/#/guide/wingspan');
    for (const [i, name] of ['Ania', 'Bartek', 'Celina', 'Darek'].entries()) {
      if (i > 1) await p.click('[data-testid=guide-add]');
      await p.fill(`[aria-label="Imię gracza ${i + 1}"]`, name);
    }
    await p.click('[data-choice="2"]');
    await settle(); await shot('80-skrzydla-start');
    await p.click('[data-testid=guide-start]');
    await p.click('[data-go=w_pick]');
    await settle(); await shot('81-skrzydla-wybor');
    await p.click('[data-go=w_bonus]');
    await p.click('[data-go=turn]');
    await step('turn'); await layout('turn'); await settle(); await shot('82-skrzydla-pusta');

    // Runda 1: 8 tur na osobę.
    const powers = ['Brązowa', 'Różowa', 'Biała', 'Turkusowa', 'Bez mocy', 'Żółta'];
    const homes = ['las', 'laka', 'woda'];
    let turn = 0;
    for (const each of [8, 7, 6, 5]) {
      for (let i = 0; i < each * 4; i++, turn++) {
        const own = Math.floor(i / 4);
        if (each >= 6 && own % 2 === 0) await bird(homes[(turn + own) % 3], turn % 10, powers[turn % 6]);
        else await visit(homes[(turn + own) % 3]);
        if (each === 7 && i === 9) {
          await step('turn'); await layout('turn'); await settle(); await shot('83-skrzydla-plansza');
          await p.click('[data-go=bird]'); await step('bird'); await layout('bird'); await settle(); await shot('84-skrzydla-gdzie');
          await p.click('.g-panel-go'); await step('place'); await layout('place'); await settle(); await shot('85-skrzydla-piora');
          await p.click('[data-num="3"]'); await step('power'); await layout('power'); await settle(); await shot('86-skrzydla-moc');
          await p.click('.pad button:has-text("Biała")'); await step('white'); await layout('white');
          for (let k = 0; k < 4; k++) await p.click('[data-testid=guide-back]');
          await step('turn');
          for (const home of homes) { await p.click(`[data-go=${home}]`); await step(home); await layout(home); await settle(); await shot(`87-skrzydla-${home}`); await p.click('[data-testid=guide-back]'); await step('turn'); }
          await p.click('[data-peek="0"]'); await p.waitForSelector('[data-testid=guide-sheet]'); await settle(); await shot('88-skrzydla-podglad');
          await p.click('[data-testid=guide-sheet] button.g-slot'); await step('fix'); await layout('fix'); await settle(); await shot('89-skrzydla-popraw');
          await p.click('.g-btn:has-text("Zostaw")'); await step('turn');
          await p.waitForTimeout(400); await p.reload(); await step('turn');
          await p.setViewportSize({ width: 320, height: 568 }); await settle(); await shot('94-skrzydla-maly');
          await p.setViewportSize({ width: 1440, height: 900 }); await settle(); await shot('95-skrzydla-duzy');
          const big = await p.evaluate(() => ({ boards: [...document.querySelectorAll('.g-table section')].filter((x) => x.getBoundingClientRect().bottom <= innerHeight).length, wide: document.documentElement.scrollWidth > innerWidth }));
          check('duży ekran pokazuje 4 plansze ' + JSON.stringify(big), big.boards === 4 && !big.wide);
          await p.setViewportSize({ width: 390, height: 844 });
          check('po przeładowaniu ta sama plansza', (await p.locator('.g-panel .g-slot.bird').count()) > 0);
        }
      }
      await step('round_end'); await layout('round_end');
      if (each === 8) { await settle(); await shot('90-skrzydla-koniec-rundy'); }
      await tap('[data-go=goal]');
      for (const [k, name] of ['Ania', 'Bartek', 'Celina', 'Darek'].entries()) {
        await p.waitForFunction((n) => document.querySelector('.g-card h2').textContent.startsWith(n), name);
        if (each === 8 && !k) await layout('goal');
        await tap(`[data-num="${k}"]`);
      }
      await step('fresh'); await layout('fresh');
      if (each === 5) { await settle(); await shot('91-skrzydla-ostatnia'); }
      await tap(each === 5 ? '[data-go=end]' : '[data-go=turn]');
    }
    check(`104 tury, dotknięcia: ${taps}, na turę ${(taps / 104).toFixed(1)}`, turn === 104 && taps / 104 < 3.6);
    await settle(); await shot('92-skrzydla-koniec');
    await p.click('[data-testid=guide-score]');
    await p.waitForFunction(() => location.hash.startsWith('#/play/'));
    const got = await p.evaluate(() => { const m = window.__app.match; return { names: m.players.map((x) => x.name).join(), patches: m.manifest_snapshot.rows.some((r) => r.id === 'nectar_forest'), birds: m.players.reduce((a, x) => a + m.inputs[x.id].birds.length, 0), goals: m.players.map((x) => m.inputs[x.id].round_goals.join('')).join() }; });
    check('kalkulator dostał punkty ' + JSON.stringify(got), got.names === 'Ania,Bartek,Celina,Darek' && got.patches && got.birds > 30 && got.goals === '0000,1111,2222,3333');
    await settle(); await shot('93-skrzydla-kalkulator');
  } catch (e) { errors.push('SCENARIUSZ: ' + e.message.split('\n')[0]); }
  await ctx.close();
  return { log, errors };
}
