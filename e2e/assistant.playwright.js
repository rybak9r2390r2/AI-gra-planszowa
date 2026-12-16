// E2E Etapu 2 Asystenta Rozgrywki (telefon 390×844):
// Na Skrzydłach + Oceania: przygotowanie z sumą 5, wybór 1. gracza, tryby nauki, akcje i szybkie
// przyciski, UNDO, arkusz w trakcie gry i powrót, przeładowanie, 4 rundy, koniec gry → arkusz.
// Azul: ręczny koniec rundy, mur/podłoga, okno <dialog> z pytaniem z flow, wybór 1. gracza, Esc,
// koniec gry → arkusz → wynik, usuwanie partii przez okno dialogowe.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('http://localhost:8765/**', async (route) => {
    let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  const p = await ctx.newPage();
  const errors = [];
  const nativeDialogs = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('dialog', (d) => { nativeDialogs.push(d.message()); d.dismiss(); });
  const log = [];
  const shot = (n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png`, fullPage: true });
  const status = () => p.textContent('[data-testid=flow-status]');
  const phase = () => p.evaluate(() => window.__app.flow.state.phase);
  const route = () => p.evaluate(() => location.hash.replace(/match_[^/]+$/, '…'));
  const pid = (name) => p.evaluate((n) => window.__app.match.players.find((x) => x.name === n).id, name);
  const pvar = (name, v) => p.evaluate(([n, id]) => { const a = window.__app; const pl = a.match.players.find((x) => x.name === n); return a.flow.state.player_vars[pl.id][id]; }, [name, v]);
  const inGroup = (sel, name) => p.locator(sel, { has: p.locator(`b:text-is("${name}")`) });
  const tap = async (locator, n) => { for (let i = 0; i < n; i++) await locator.click(); };
  const toast = async () => { await p.waitForSelector('[data-testid=toast]'); return p.textContent('[data-testid=toast]'); };
  const newMatch = async (gameId, patch) => {
    await p.goto(`http://localhost:8765/#/new/${gameId}`);
    await p.waitForSelector('[data-testid=start-assistant]');
    if (patch) await p.check(`[data-patch="${patch}"]`);
    const inputs = p.locator('.player-input input');
    await inputs.nth(0).fill('Ania');
    await inputs.nth(1).fill('Bob');
  };

  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');

    // ================= Na Skrzydłach + Oceania =================
    await newMatch('wingspan-base', 'wingspan-exp-oceania');
    log.push('ekran startu: ' + (await p.$$eval('.sticky-actions button', (b) => b.map((x) => x.textContent).join(' | '))));
    await p.click('[data-testid=start-assistant]');
    await p.waitForSelector('[data-testid=flow-status]');
    log.push(`start z Asystentem → ${await route()} | ${await status()}`);
    await p.click('[data-start-player="Ania"]');
    log.push('start bez sumy 5 → ' + (await toast()));
    const sums = (n) => inGroup('.sum-player', n);
    await tap(sums('Ania').locator('[aria-label="Zatrzymane karty ptaków: +1"]'), 3);
    await tap(sums('Ania').locator('[aria-label="Zatrzymane żetony pożywienia: +1"]'), 2);
    await tap(sums('Bob').locator('[aria-label="Zatrzymane karty ptaków: +1"]'), 5); // max 5: potem „+” wyłączony
    log.push('sumy: ' + (await p.$$eval('[data-testid=sum-status]', (e) => e.map((x) => x.textContent).join(', '))) + ' | Bob „+” przy max: ' + (await sums('Bob').locator('[aria-label="Zatrzymane karty ptaków: +1"]').isDisabled()));
    await p.click('[data-check="setup:rozdanie"]');
    log.push('odhaczony punkt: ' + (await p.getAttribute('[data-check="setup:rozdanie"]', 'aria-pressed')));
    await shot('30-asystent-przygotowanie');
    await p.click('[data-start-player="Ania"]');
    await p.waitForSelector('[data-action]');
    log.push('po starcie: ' + (await status()) + ' | gracz: ' + (await p.textContent('[data-testid=turn-player]')));

    log.push(`kroki „Uczę się zasad”: ${await p.locator('.flow-action .steps').count()}`);
    await p.click('[data-testid=mode-expert]');
    log.push(`kroki „Znam zasady”: ${await p.locator('.flow-action .steps').count()}`);
    await p.click('[data-testid=mode-learning]');

    await p.click('[data-action="zagraj_ptaka"]');
    log.push('ostatnia akcja: ' + (await p.textContent('[data-testid=last-action] > div')) + ' | przypomnień: ' + (await p.locator('[data-testid=last-action] .triggers li').count()) + ' | status: ' + (await status()));
    log.push('przyciski: ' + (await p.$$eval('[data-quick]', (e) => e.map((x) => x.textContent + (x.disabled ? ' (wył.)' : '')).join(', '))));
    await p.click('[data-quick="+1 nektar (Las)"]');
    const n1 = await pvar('Ania', 'nektar_las');
    await p.click('[data-testid=flow-undo]');
    const n0 = await pvar('Ania', 'nektar_las');
    await p.click('[data-quick="+1 nektar (Las)"]');
    log.push(`nektar Ani: klik ${n1}, cofnij ${n0}, znowu ${await pvar('Ania', 'nektar_las')} (Bob: ${await pvar('Bob', 'nektar_las')})`);
    await shot('31-asystent-akcja');

    await p.click('[data-action="zloz_jaja"]'); // Bob
    await p.click('[data-quick="+2 jaja"]');
    await p.click('[data-testid=flow-to-sheet]');
    await p.waitForSelector('[data-testid=back-to-assistant]');
    const bobId = await pid('Bob');
    log.push(`arkusz w trakcie gry: ${await route()} | jaja Boba w arkuszu: ${JSON.stringify(await p.evaluate((id) => window.__app.match.inputs[id].eggs, bobId))} | ${await toast()}`);
    await p.click('[data-testid=back-to-assistant]');
    await p.waitForSelector('[data-testid=flow-status]');
    log.push('powrót do Asystenta: ' + (await status()));
    await p.reload();
    await p.waitForSelector('[data-testid=flow-status]');
    log.push('po przeładowaniu: ' + (await status()) + ` | zdarzeń: ${await p.evaluate(() => window.__app.match.flow_state.events.length)}`);

    // Rundy: kliki do wyczerpania budżetów, cel rundy na końcu każdej.
    const goals = { 1: ['Ania', 4], 2: ['Bob', 2], 3: ['Ania', 1], 4: ['Bob', 5] };
    for (let r = 1; r <= 4; r++) {
      let clicks = 0;
      while ((await phase()) === 'playing') {
        await p.click('[data-action="zdobadz_pozywienie"]');
        clicks++;
      }
      if (r === 1) await shot('32-asystent-koniec-rundy');
      const [who, pts] = goals[r];
      await tap(inGroup('.var-player', who).locator('[aria-label="Punkty za cel rundy: +1"]'), pts);
      await p.click('[data-testid=flow-close-round]');
      log.push(`runda ${r}: ${clicks} kliknięć do końca rundy → ${await status()}`);
    }
    await shot('33-asystent-koniec-gry');
    log.push('koniec gry, lista: ' + (await p.locator('.checklist li').count()) + ' punkty');
    await p.click('[data-testid=flow-finish]');
    await p.waitForSelector('.page.play');
    const aniaId = await pid('Ania');
    const inputs = await p.evaluate(() => window.__app.match.inputs);
    log.push(`po „Przejdź do punktacji”: ${await route()} | ${await toast()}`);
    log.push(`arkusz: cele Ani ${JSON.stringify(inputs[aniaId].round_goals)}, Boba ${JSON.stringify(inputs[bobId].round_goals)}, nektar Las Ani ${JSON.stringify(inputs[aniaId].nectar_forest)}, jaja Boba ${JSON.stringify(inputs[bobId].eggs)}, pożywienie Ani ${JSON.stringify(inputs[aniaId].cached_food)}`);
    log.push('przycisk powrotu do Asystenta po końcu gry: ' + (await p.locator('[data-testid=back-to-assistant]').count()));
    await p.goto('http://localhost:8765/#/');
    await p.waitForSelector('[data-testid=resume]');
    log.push('wznów (gra Asystenta zakończona): ' + (await p.getAttribute('[data-testid=resume]', 'href')).replace(/match_.+$/, '…'));

    // ================= Azul =================
    await newMatch('azul');
    await p.click('[data-testid=start-assistant]');
    await p.waitForSelector('[data-start-player="Bob"]');
    await p.click('[data-start-player="Bob"]');
    log.push('Azul: ' + (await status()));
    await p.click('[data-action="wez_kafelki"]'); // Bob
    await p.click('[data-quick="Znacznik 1. gracza na podłogę"]');
    await p.click('[data-action="wez_kafelki"]'); // Ania
    await tap(p.locator('[data-quick="+1 kafelek na podłogę"]'), 2);
    log.push('kolor przycisku podłogi: ' + (await p.getAttribute('[data-quick="+1 kafelek na podłogę"]', 'class')));
    await p.click('[data-testid=flow-end-round]');
    await p.waitForSelector('[data-testid=flow-close-round]');
    await tap(inGroup('.var-player', 'Ania').locator('[aria-label="Punkty z muru (runda): +1"]'), 3);
    await tap(inGroup('.var-player', 'Bob').locator('[aria-label="Punkty z muru (runda): +1"]'), 2);
    const tones = await p.$$eval('.round-vars .var-row', (rows) => rows.map((r) => `${r.classList.contains('tone-main') ? 'zielony' : r.classList.contains('tone-penalty') ? 'czerwony' : '-'} ${r.querySelector('.var-value').textContent}`));
    log.push('panel końca rundy (Ania mur, podłoga, Bob mur, podłoga): ' + tones.join(', '));
    await shot('34-azul-koniec-rundy');
    await p.click('[data-testid=flow-close-round]');
    await p.waitForSelector('dialog[open]');
    log.push(`okno: ${await p.textContent('dialog h2')} — ${await p.textContent('dialog .dlg-message')} [${await p.$$eval('dialog button', (b) => b.map((x) => x.textContent).join(' | '))}]`);
    await shot('35-azul-dialog');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(100);
    log.push(`Esc: okno ${await p.locator('dialog').count()}, faza ${await phase()}, panel rundy ${await p.locator('[data-testid=flow-close-round]').count()}`);
    await p.click('[data-testid=flow-close-round]');
    await p.click('dialog button:has-text("Nie, następna runda")');
    await p.waitForSelector('dialog[open] h2:has-text("Kto zaczyna")');
    log.push('drugie okno: ' + (await p.textContent('dialog h2')) + ' [' + (await p.$$eval('dialog button', (b) => b.map((x) => x.textContent).join(' | '))) + ']');
    await p.click('dialog button:has-text("Ania")');
    await p.waitForSelector('[data-action]');
    log.push('runda 2: ' + (await status()));
    await p.click('[data-action="wez_kafelki"]'); // Ania
    await p.click('[data-testid=flow-end-round]');
    await tap(inGroup('.var-player', 'Bob').locator('[aria-label="Punkty z muru (runda): +1"]'), 4);
    await p.click('[data-testid=flow-close-round]');
    await p.click('dialog button:has-text("Tak, koniec gry")');
    await p.waitForSelector('[data-testid=flow-finish]');
    log.push(`koniec gry: ${await status()} | drugie okno: ${await p.locator('dialog').count()}`);
    await p.click(`.var-player:has(b:text-is("Ania")) [aria-label="Pełne poziome rzędy: +1"]`);
    await p.click('[data-testid=flow-finish]');
    await p.waitForSelector('.page.play');
    const totals = await p.evaluate(() => { const a = window.__app; return Object.fromEntries(a.match.players.map((pl) => [pl.name, a.result.totals[pl.id]])); });
    const azulIn = await p.evaluate(() => window.__app.match.inputs);
    log.push(`Azul arkusz: rundy Ani ${JSON.stringify(azulIn[await pid('Ania')].rounds)}, Boba ${JSON.stringify(azulIn[await pid('Bob')].rounds)} | sumy (oczek. Ania 3, Bob 5): ${JSON.stringify(totals)}`);
    await p.click('[data-testid=reveal]');
    await p.click('[data-testid=finish]');
    await p.waitForSelector('text=Zagraj ponownie');
    await p.click('.sticky-actions button:has-text("Usuń")');
    await p.waitForSelector('dialog[open]');
    log.push(`usuwanie: ${await p.textContent('dialog h2')} [${await p.$$eval('dialog button', (b) => b.map((x) => x.textContent + (x.className.includes('danger') ? ' (czerwony)' : '')).join(' | '))}]`);
    await p.click('[data-testid=dialog-cancel]');
    log.push('po „Anuluj”: ' + (await route()));
    await p.click('.sticky-actions button:has-text("Usuń")');
    await p.click('[data-testid=dialog-ok]');
    await p.waitForSelector('[data-game]');
    log.push('po „Usuń”: ' + (await route()) + ` | partii w bazie: ${await p.evaluate(async () => (await window.__app.db.listMatches()).length)}`);
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await shot('99-blad-asystent');
  }
  log.push('natywne okna (confirm/alert): ' + JSON.stringify(nativeDialogs));
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await ctx.close();
  return log.join('\n');
}
