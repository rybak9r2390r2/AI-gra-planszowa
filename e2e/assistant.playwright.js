// E2E Asystenta Rozgrywki, układ „pilota” z Etapu 2.5 (telefon 390×844):
// Na Skrzydłach + Oceania: karty przygotowania (Krok x z 3), Kto zaczyna?, wybór akcji i karta akcji,
// komendy głosowe (atrapa SpeechRecognition), lektor (atrapa speechSynthesis), zakładki Gracze /
// Etapy / Arkusz, przeładowanie, 4 rundy, koniec gry → arkusz. Azul: Pomiń przygotowanie,
// zamykanie rundy kartami (wyniki → porządki → pytanie z flow → Kto zaczyna?), koniec gry → wynik.
// W turze i na karcie akcji strona nie może się przewijać.
// Od Przewodnika (Etap v2) ekran startu nie ma już przycisku Asystenta: partia startuje przez
// window.__app.startMatch("assistant"), a silnik flow zostaje pod przyszły czytnik kart.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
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
    window.__say = (alts) => {
      const r = window.__rec;
      r.onresult && r.onresult({ resultIndex: 0, results: [Object.assign(alts.map((t) => ({ transcript: t })), { isFinal: true })] });
      r.onend && r.onend();
    };
    window.__spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: (u) => window.__spoken.push(u.text), cancel: () => {} } });
  });
  const p = await ctx.newPage();
  const errors = [];
  const nativeDialogs = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('dialog', (d) => { nativeDialogs.push(d.message()); d.dismiss(); });
  const log = [];
  const shot = (n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png` });
  const status = () => p.textContent('[data-testid=flow-status]');
  const phase = () => p.evaluate(() => window.__app.flow.state.phase);
  const card = () => p.getAttribute('.flow-now', 'data-card');
  const route = () => p.evaluate(() => location.hash.replace(/match_[^/]+$/, '…'));
  const pid = (name) => p.evaluate((n) => window.__app.match.players.find((x) => x.name === n).id, name);
  const pvar = (name, v) => p.evaluate(([n, id]) => { const a = window.__app; const pl = a.match.players.find((x) => x.name === n); return a.flow.state.player_vars[pl.id][id]; }, [name, v]);
  const overflow = () => p.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const inGroup = (sel, name) => p.locator(sel, { has: p.locator(`b:text-is("${name}")`) });
  const tap = async (locator, n) => { for (let i = 0; i < n; i++) await locator.click(); };
  const toast = async () => { await p.waitForSelector('[data-testid=toast]'); return p.textContent('[data-testid=toast]'); };
  const say = async (text) => { await p.click('[data-testid=flow-mic]'); await p.evaluate((t) => window.__say([t]), text); return toast(); };
  const newMatch = async (gameId, patch) => {
    await p.goto(`http://localhost:8765/#/new/${gameId}`);
    await p.waitForSelector('[data-testid=start-guide]');
    if (patch) await p.check(`[data-patch="${patch}"]`);
    const inputs = p.locator('.player-input input');
    await inputs.nth(0).fill('Ania');
    await inputs.nth(1).fill('Bob');
    await p.evaluate(() => window.__app.startMatch('assistant'));
    await p.waitForSelector('.flow-now');
  };

  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');

    // ================= Na Skrzydłach + Oceania =================
    await newMatch('wingspan-base', 'wingspan-exp-oceania');
    log.push(`start → ${await route()} | ${await status()} | karta ${await card()} | ${await p.textContent('[data-testid=flow-progress]')} | zakładki: ${await p.$$eval('.nav-btn', (b) => b.map((x) => x.textContent).join(' '))}`);
    await shot('40-pilot-przygotowanie');
    await p.click('[data-check="setup:rozdanie"]');
    await p.click('[data-testid=flow-next]');
    log.push(`karta 2: ${await card()} | ${await p.textContent('[data-testid=flow-progress]')}`);
    const sums = (n) => inGroup('.sum-player', n);
    await tap(sums('Ania').locator('[aria-label="Zatrzymane karty ptaków: +1"]'), 3);
    await tap(sums('Ania').locator('[aria-label="Zatrzymane żetony pożywienia: +1"]'), 2);
    await tap(sums('Bob').locator('[aria-label="Zatrzymane karty ptaków: +1"]'), 5);
    log.push('sumy: ' + (await p.$$eval('[data-testid=sum-status]', (e) => e.map((x) => x.textContent).join(', '))));
    await p.click('[data-testid=flow-back]');
    log.push(`Wstecz → ${await card()}, odhaczone zostało: ${await p.getAttribute('[data-check="setup:rozdanie"]', 'aria-pressed')}`);
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=flow-next]');
    log.push(`karta 3: ${await card()} | przyciski: ${await p.$$eval('.flow-now .pick-grid button', (b) => b.map((x) => x.textContent).join(' | '))}`);
    await p.click('[data-start-player="Ania"]');
    await p.waitForSelector('[data-action]');
    log.push(`tura: ${await status()} | karta ${await card()} | gracz ${await p.textContent('[data-testid=turn-player]')} | przewijanie: ${await overflow()} px`);
    await shot('41-pilot-tura');

    // Karta akcji (tryb nauki: kroki), szybkie przyciski, Cofnij, głos.
    await p.click('[data-action="zagraj_ptaka"]');
    log.push(`akcja: ${await card()} | ${await p.textContent('[data-testid=last-action]')} | kroki ${await p.locator('.flow-now .steps li').count()}, przypomnienia ${await p.locator('.flow-now .triggers li').count()} | przewijanie: ${await overflow()} px`);
    await shot('42-pilot-akcja');
    await p.click('[data-quick="+1 nektar (Las)"]');
    await p.click('[data-testid=flow-undo]');
    log.push(`klik + Cofnij: nektar Ani ${await pvar('Ania', 'nektar_las')}, karta ${await card()}`);
    log.push('głos „nektar las”: ' + (await say('nektar las')) + ` → nektar Ani ${await pvar('Ania', 'nektar_las')}`);
    log.push('głos „nektar”: ' + (await say('nektar')));
    log.push('głos „dalej”: ' + (await say('dalej')) + ` → karta ${await card()}, ${await status()}`);
    log.push('głos „złóż jaja”: ' + (await say('złóż jaja')) + ` → karta ${await card()}`);
    await p.click('[data-quick="+2 jaja"]');
    await p.click('[data-testid=flow-next]');

    // Ustawienia: tryb „Znam zasady” i lektor.
    await p.click('[data-testid=flow-settings]');
    await p.waitForSelector('[data-testid=flow-settings-panel]');
    await p.click('[data-testid=mode-expert]');
    await p.check('[data-testid=voice-out]');
    await p.click('[data-testid=flow-settings-panel] button[aria-label="Zamknij"]');
    await p.click('[data-action="dobierz_karty"]');
    log.push(`„Znam zasady”: karta ${await card()}, kroki ${await p.locator('.flow-now .steps li').count()} | lektor: ${JSON.stringify(await p.evaluate(() => window.__spoken.slice(-1)[0]))}`);
    await p.click('[data-testid=flow-next]');

    // Zakładki.
    await p.click('[data-tab="players"]');
    log.push(`Gracze: liczników ${await p.locator('[data-testid=flow-vars] .var-row').count()}, jaja Boba ${await inGroup('.var-player', 'Bob').locator('[data-var$=":jaja"] [data-testid=var-value]').textContent()}`);
    await shot('43-pilot-gracze');
    await p.click('[data-tab="stages"]');
    log.push(`Etapy: ${await p.$$eval('.stage', (s) => s.map((x) => (x.classList.contains('on') ? '[' : '') + x.querySelector('h3').textContent + (x.classList.contains('on') ? ']' : '')).join(' → '))}`);
    await p.click('[data-tab="sheet"]');
    await p.waitForSelector('[data-testid=back-to-assistant]');
    const bobId = await pid('Bob');
    log.push(`Arkusz: ${await route()} | jaja Boba ${JSON.stringify(await p.evaluate((id) => window.__app.match.inputs[id].eggs, bobId))}`);
    await p.click('[data-testid=back-to-assistant]');
    await p.waitForSelector('.flow-now');
    log.push(`powrót: zakładka ${await p.getAttribute('.nav-btn.on', 'data-tab')}, karta ${await card()}`);
    await p.reload();
    await p.waitForSelector('.flow-now');
    log.push(`po przeładowaniu: ${await status()} | zdarzeń: ${await p.evaluate(() => window.__app.match.flow_state.events.length)}`);

    // 4 rundy: akcja → karta → dalej, do końca budżetu; potem karty końca rundy.
    const goals = { 1: ['Ania', 4], 2: ['Bob', 2], 3: ['Ania', 1], 4: ['Bob', 5] };
    for (let r = 1; r <= 4; r++) {
      let clicks = 0;
      while ((await card()) === 'choose' || (await card()) === 'action') {
        if ((await card()) === 'action') await p.click('[data-testid=flow-next]');
        else await p.click('[data-action="zdobadz_pozywienie"]');
        clicks++;
      }
      const cards = [await card()];
      const [who, pts] = goals[r];
      await tap(inGroup('.var-player', who).locator('[aria-label="Punkty za cel rundy: +1"]'), pts);
      if (r === 1) await shot('44-pilot-koniec-rundy');
      await p.click('[data-testid=flow-next]');
      cards.push(await card());
      await p.click('[data-testid=flow-close-round]');
      log.push(`runda ${r}: ${clicks} kliknięć, karty ${cards.join(' → ')} → ${await status()}`);
    }
    log.push(`koniec gry: karta ${await card()}`);
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=flow-finish]');
    await p.waitForSelector('.page.play');
    const aniaId = await pid('Ania');
    const inputs = await p.evaluate(() => window.__app.match.inputs);
    log.push(`arkusz: cele Ani ${JSON.stringify(inputs[aniaId].round_goals)}, Boba ${JSON.stringify(inputs[bobId].round_goals)}, nektar Las Ani ${JSON.stringify(inputs[aniaId].nectar_forest)}, jaja Boba ${JSON.stringify(inputs[bobId].eggs)}`);
    log.push(`lektor (ostatnie 2): ${JSON.stringify(await p.evaluate(() => window.__spoken.slice(-2)))}`);

    // ================= Azul =================
    await newMatch('azul');
    await p.click('[data-testid=flow-skip-setup]');
    log.push(`Azul „Pomiń przygotowanie” → ${await card()}`);
    await p.click('[data-start-player="Bob"]');
    await p.click('[data-action="wez_kafelki"]'); // Bob
    await p.click('[data-quick="Znacznik 1. gracza na podłogę"]');
    log.push(`Azul karta akcji: przycisk ${await p.textContent('[data-testid=flow-next]')} | kolor znacznika: ${await p.getAttribute('[data-quick="Znacznik 1. gracza na podłogę"]', 'class')}`);
    await p.click('[data-testid=flow-next]');
    await p.click('[data-action="wez_kafelki"]'); // Ania
    await tap(p.locator('[data-quick="+1 kafelek na podłogę"]'), 2);
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=flow-end-round]');
    log.push(`koniec rundy: ${await card()} | ${await p.textContent('[data-testid=flow-progress]')} | wstecz: ${await p.textContent('[data-testid=flow-back]')}`);
    await tap(inGroup('.var-player', 'Ania').locator('[aria-label="Punkty z muru (runda): +1"]'), 3);
    await tap(inGroup('.var-player', 'Bob').locator('[aria-label="Punkty z muru (runda): +1"]'), 2);
    const tones = await p.$$eval('.round-vars .var-row', (rows) => rows.map((r) => `${r.classList.contains('tone-main') ? 'zielony' : r.classList.contains('tone-penalty') ? 'czerwony' : '-'} ${r.querySelector('.var-value').textContent}`));
    log.push('wyniki rundy (Ania mur, podłoga, Bob mur, podłoga): ' + tones.join(', '));
    await shot('45-azul-wyniki-rundy');
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=flow-next]');
    log.push(`karta pytania: ${await card()} | „${await p.textContent('[data-testid=end-question]')}” | okna <dialog>: ${await p.locator('dialog').count()}`);
    await shot('46-azul-pytanie');
    log.push('głos „nie”: ' + (await say('nie')) + ` → ${await card()} | ${await p.textContent('[data-testid=flow-progress]')}`);
    await p.click('[data-next-player="Ania"]');
    log.push('runda 2: ' + (await status()) + ` | karta ${await card()}`);
    await p.click('[data-action="wez_kafelki"]');
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=flow-end-round]');
    await tap(inGroup('.var-player', 'Bob').locator('[aria-label="Punkty z muru (runda): +1"]'), 4);
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=answer-yes]');
    log.push(`koniec gry: ${await status()} | karta ${await card()}`);
    await p.click(`.var-player:has(b:text-is("Ania")) [aria-label="Pełne poziome rzędy: +1"]`);
    await p.click('[data-testid=flow-next]');
    await p.click('[data-testid=flow-finish]');
    await p.waitForSelector('.page.play');
    const totals = await p.evaluate(() => { const a = window.__app; return Object.fromEntries(a.match.players.map((pl) => [pl.name, a.result.totals[pl.id]])); });
    log.push(`Azul sumy (oczek. Ania 3, Bob 5): ${JSON.stringify(totals)}`);
    await p.click('[data-testid=reveal]');
    await p.click('[data-testid=finish]');
    await p.waitForSelector('text=Zagraj ponownie');
    await p.click('.sticky-actions button:has-text("Usuń")');
    await p.click('[data-testid=dialog-ok]');
    await p.waitForSelector('[data-game]');
    log.push('usunięcie partii przez <dialog>: ' + (await route()));
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await shot('99-blad-asystent');
  }
  log.push('natywne okna (confirm/alert): ' + JSON.stringify(nativeDialogs));
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await ctx.close();
  return log.join('\n');
}
