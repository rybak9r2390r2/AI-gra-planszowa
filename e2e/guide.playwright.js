// E2E Przewodnika Krok po Kroku (Asystent Rozgrywki v2), telefon 390×844:
// Na Skrzydłach + Oceania: przygotowanie bez żadnych liczników graczy, Cofnij, Szczegóły / Dodatki,
// karta Rundy 1 (kafelek Zagraj ptaka otwiera opis), głos (atrapa SpeechRecognition), lektor
// (atrapa speechSynthesis), DALEJ ▾ i skok, Historia, Zasady, Arkusz Punktów i powrót, przeładowanie,
// tryb offline (Service Worker) i 🤖 Zapytaj AI (bez klucza i z przechwyconym Gemini).
// Azul: runda → „Nie — następna runda” (Runda 2) → „Tak — przejdź do Arkusza Punktów”.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8765' });
  let offline = false;
  const gemini = [];
  await ctx.route('https://generativelanguage.googleapis.com/**', async (route) => {
    gemini.push(JSON.parse(route.request().postData() || '{}'));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Tak. Nektar zastępuje dowolne pożywienie, także przy mocach ptaków.' }] }, finishReason: 'STOP' }] }) });
  });
  await ctx.route('http://localhost:8765/**', async (route) => {
    if (offline) return route.abort('internetdisconnected');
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
    window.__cancelled = 0;
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: (u) => window.__spoken.push(u.text), cancel: () => { window.__cancelled++; } } });
  });
  const p = await ctx.newPage();
  const errors = [];
  const nativeDialogs = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('dialog', (d) => { nativeDialogs.push(d.message()); d.dismiss(); });
  const log = [];
  const shot = (n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png` });
  const text = (sel) => p.textContent(sel);
  const badge = () => text('[data-testid=guide-badge]');
  const title = () => text('[data-testid=guide-title]');
  const route = () => p.evaluate(() => location.hash.replace(/match_[^/]+$/, '…'));
  const overflow = () => p.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const bottomOf = (sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom), sel);
  const done = () => p.click('[data-testid=guide-done]');
  const toast = async () => { await p.waitForSelector('[data-testid=toast]'); return text('[data-testid=toast]'); };
  const say = async (t) => { await p.click('[data-testid=guide-mic]'); await p.evaluate((x) => window.__say([x]), t); return toast(); };
  const newMatch = async (gameId, patch) => {
    await p.goto(`http://localhost:8765/#/new/${gameId}`);
    await p.waitForSelector('[data-testid=start-guide]');
    log.push(`ekran startu ${gameId}: ${await p.$$eval('.sticky-actions button', (b) => b.map((x) => `[${x.textContent}]`).join(' '))}, stary przycisk Asystenta: ${await p.locator('[data-testid=start-assistant]').count()}`);
    if (patch) await p.check(`[data-patch="${patch}"]`);
    const inputs = p.locator('.player-input input');
    await inputs.nth(0).fill('Ania');
    await inputs.nth(1).fill('Bob');
    await p.click('[data-testid=start-guide]');
    await p.waitForSelector('[data-testid=guide-now]');
  };
  const noForms = () => p.evaluate(() => document.querySelectorAll('.page.guide input:not([type=checkbox]), .page.guide .stepper, .page.guide select').length);

  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');
    await p.waitForFunction(() => window.__app?.ui.offlineReady, null, { timeout: 15000 });

    // ================= Na Skrzydłach + Oceania =================
    await newMatch('wingspan-base', 'wingspan-exp-oceania');
    log.push(`start → ${await route()} | ${await badge()} | „${await title()}” | motyw ${await p.evaluate(() => document.documentElement.dataset.theme)} | pasek: ${await p.$$eval('.g-top a, .g-top .g-title, .g-top button', (e) => e.map((x) => x.textContent.trim()).join(' · '))}`);
    log.push(`zakładki: ${await p.$$eval('.g-nav-btn', (b) => b.map((x) => x.textContent).join(' | '))} | Ukończone widoczne: ${await p.locator('[data-testid=guide-completed]').count()} | DALEJ: ${await text('[data-testid=guide-upcoming-toggle]')}`);
    const colors = await p.evaluate(() => {
      const c = (s, prop) => getComputedStyle(document.querySelector(s))[prop];
      return { top: c('.g-top', 'backgroundColor'), bg: c('.page.guide', 'backgroundColor'), card: c('.g-now', 'backgroundColor'), badge: c('.g-badge', 'backgroundColor'), primary: c('.g-primary', 'backgroundColor'), h: Math.round(document.querySelector('.g-primary').getBoundingClientRect().height) };
    });
    log.push('kolory: ' + JSON.stringify(colors));
    await shot('50-przewodnik-start');
    log.push(`pola formularzy w przewodniku: ${await noForms()}`);
    await p.click('[data-testid=guide-details-toggle]');
    log.push(`Szczegóły / Dodatki: ${JSON.stringify(await p.$$eval('[data-testid=guide-details] li', (l) => l.map((x) => x.textContent)))}`);
    await done();
    log.push(`ZALICZONE → ${await badge()} | Ukończone: ${await text('[data-testid=guide-last-done]')} | przykład: ${await text('[data-testid=guide-example]')}`);
    await shot('51-przewodnik-krok2');
    await p.click('[data-testid=guide-undo]');
    log.push(`Cofnij → ${await badge()} | „${await title()}” | Ukończone: ${await p.locator('[data-testid=guide-completed]').count()}`);
    for (let i = 0; i < 4; i++) await done();
    log.push(`po 4 krokach: ${await badge()} | zwinięte: ${await text('[data-testid=guide-older]')}`);
    await p.click('[data-testid=guide-older]');
    log.push(`rozwinięte starsze: ${await p.locator('.g-older-list li').count()}`);
    await p.click('[data-testid=guide-older]');
    await done();
    log.push(`Runda 1: ${await badge()} | „${await title()}” | przycisk: ${await text('[data-testid=guide-done]')} | kafelki: ${await p.$$eval('[data-action]', (b) => b.map((x) => x.textContent).join(' | '))}`);
    log.push(`Runda 1: przewijanie ${await overflow()} px, dół przycisku ZALICZONE ${await bottomOf('[data-testid=guide-done]')} px (nawigacja od ${844 - 64} px)`);
    await shot('52-przewodnik-runda1');
    await p.click('[data-action="zagraj_ptaka"]');
    log.push(`kafelek Zagraj ptaka: ${(await text('[data-testid=guide-action-panel]')).replace(/\s+/g, ' ').slice(0, 160)}…`);
    await shot('53-przewodnik-zagraj-ptaka');
    await p.click('[data-testid=guide-action-close]');
    log.push(`Rozumiem — zamknij: panel ${await p.locator('[data-testid=guide-action-panel]').count()}`);

    // Głos i lektor.
    log.push('głos „jaja”: ' + (await say('jaja')) + ` → panel: ${(await text('[data-testid=guide-action-panel] b'))}`);
    log.push('głos „szczegóły”: ' + (await say('szczegóły')) + ` → ${await p.locator('[data-testid=guide-details] li').count()} punktów`);
    await p.click('[data-testid=guide-read]');
    log.push(`🔊: „${(await p.evaluate(() => window.__spoken.at(-1))).slice(0, 70)}…” | przycisk ${await text('[data-testid=guide-read]')}`);
    await p.click('[data-testid=guide-read]');
    log.push(`🔊 ponownie: zatrzymano (cancel ${await p.evaluate(() => window.__cancelled)}), przycisk ${await text('[data-testid=guide-read]')}`);
    log.push('głos „dalej”: ' + (await say('dalej')) + ` → ${await badge()}`);
    log.push('głos „cofnij”: ' + (await say('cofnij')) + ` → ${await badge()}`);
    log.push('głos „banan”: ' + (await say('banan')));

    // DALEJ ▾: podgląd i skok, potem Cofnij wraca do ostatnio zaliczonego.
    await p.click('[data-testid=guide-upcoming-toggle]');
    log.push(`DALEJ: ${await p.locator('[data-next-step]').count()} kroków, pierwszy: ${await text('[data-next-step] .g-bar-text')}`);
    await p.click('[data-next-step="runda_2"] .g-next-bar');
    await p.click('[data-next-step="runda_2"] [data-testid=guide-jump]');
    log.push(`skok → ${await badge()} | Ukończone: ${await text('[data-testid=guide-last-done] .g-bar-text')}`);
    await p.click('[data-testid=guide-undo]');
    log.push(`Cofnij po skoku → ${await badge()}`);

    // Arkusz Punktów i powrót.
    await p.click('[data-tab="sheet"]');
    await p.waitForSelector('[data-testid=back-to-guide]');
    log.push(`Arkusz Punktów: ${await route()} | przycisk: ${await text('[data-testid=back-to-guide]')} | motyw arkusza ${await p.evaluate(() => document.documentElement.dataset.theme)}`);
    await p.click('[data-testid=back-to-guide]');
    await p.waitForSelector('[data-testid=guide-now]');
    log.push(`powrót: ${await route()} | zakładka ${await p.getAttribute('.g-nav-btn.on', 'data-tab')} | ${await badge()}`);

    // Przeładowanie: zapisany krok wraca.
    await p.reload();
    await p.waitForSelector('[data-testid=guide-now]');
    log.push(`po przeładowaniu: ${await badge()} | zapis: ${JSON.stringify(await p.evaluate(() => { const g = window.__app.match.guide_state; return { current: g.currentStepId, done: g.completedStepIds.length, round: g.roundCounter }; }))}`);

    // Historia i Zasady.
    await done();
    await p.click('[data-tab="history"]');
    log.push(`Historia: ${await p.locator('.g-history-item').count()} wpisów, najnowszy: ${(await text('.g-history-item .g-bar-text')).trim()}`);
    await shot('54-przewodnik-historia');
    await p.click('.g-history-item[data-log="2"] [data-testid=guide-rewind]');
    log.push(`Wróć tutaj (wpis 3) → zakładka ${await p.getAttribute('.g-nav-btn.on', 'data-tab')} | ${await badge()}`);
    await p.click('[data-tab="rules"]');
    log.push(`Zasady: mapa ${await p.locator('[data-map-step]').count()} kroków, bieżący ${await p.getAttribute('[data-map-step][aria-current=step]', 'data-map-step')} | ściągawka: ${await p.locator('.g-cheat-item').count()} | ustawienia: ${await p.$$eval('.g-setting span', (s) => s.map((x) => x.textContent).join(' | '))}`);
    await shot('55-przewodnik-zasady');
    await p.check('[data-testid=guide-theme]');
    log.push(`ciemny motyw: ${await p.evaluate(() => document.documentElement.dataset.theme)} / tło ${await p.evaluate(() => getComputedStyle(document.querySelector('.page.guide')).backgroundColor)}`);
    await p.uncheck('[data-testid=guide-theme]');
    await p.check('[data-testid=guide-auto-read]');
    await p.click('[data-map-step="runda_1"]');
    log.push(`skok z mapy → ${await badge()} | auto-lektor: „${(await p.evaluate(() => window.__spoken.at(-1))).slice(0, 40)}…”`);
    await p.click('[data-tab="rules"]');
    await p.uncheck('[data-testid=guide-auto-read]');
    await p.click('[data-tab="guide"]');

    // 🤖 Zapytaj AI: bez klucza (kopiowanie), potem z kluczem (przechwycone Gemini).
    await p.click('[data-testid=guide-ai]');
    await p.fill('[data-testid=guide-ai-question]', 'Czy mogę użyć nektaru jako dowolnego jedzenia do mocy tej karty?');
    log.push(`AI bez klucza: przyciski ${await p.$$eval('[data-testid=guide-ai-modal] button', (b) => b.map((x) => x.textContent).join(' | '))} | link: ${await text('[data-testid=guide-ai-key]')}`);
    await p.click('[data-testid=guide-ai-copy]');
    log.push('kopiuj: ' + (await toast()) + ` | schowek: „${(await p.evaluate(() => navigator.clipboard.readText())).split('\n')[0]}”`);
    await shot('56-przewodnik-ai');
    await p.click('[data-testid=guide-ai-modal] button[aria-label="Zamknij"]');
    await p.evaluate(() => window.__app.saveAiSettings({ ...window.__app.aiSettings, gemini_api_key: 'TEST-KEY-1234' }));
    await p.click('[data-testid=guide-ai]');
    await p.fill('[data-testid=guide-ai-question]', 'Czy mogę użyć nektaru jako dowolnego jedzenia?');
    await p.click('[data-testid=guide-ai-send]');
    await p.waitForSelector('[data-testid=guide-ai-answer]');
    const req = gemini.at(-1);
    log.push(`Gemini: odpowiedź „${(await text('[data-testid=guide-ai-answer] p'))}” | responseMimeType ${req.generationConfig.responseMimeType ?? '(tekst)'} | kontekst: ${/Na Skrzydłach/.test(req.contents[0].parts.at(-1).text) && /Oceania/.test(req.contents[0].parts.at(-1).text) && /RUNDA 1 z 4/.test(req.contents[0].parts.at(-1).text)}`);
    await p.click('[data-testid=guide-ai-speak]');
    log.push(`🔊 Przeczytaj odpowiedź: „${await p.evaluate(() => window.__spoken.at(-1))}”`);
    await p.click('[data-testid=guide-ai-modal] button[aria-label="Zamknij"]');
    await p.evaluate(() => window.__app.saveAiSettings({ ...window.__app.aiSettings, gemini_api_key: '' }));

    // Offline (Service Worker): przeładowanie, wznowienie i ZALICZONE bez sieci.
    offline = true;
    await p.reload();
    await p.waitForSelector('[data-testid=guide-now]');
    const before = await badge();
    await done();
    log.push(`offline: wznowiono ${before} → ZALICZONE → ${await badge()}`);
    await p.goto('http://localhost:8765/#/');
    await p.waitForSelector('[data-testid=resume]');
    log.push(`offline: trwające partie ${await p.$$eval('[data-testid=resume] b', (b) => b.map((x) => x.textContent).join(' | '))}`);
    await p.click('[data-testid=resume]');
    await p.waitForSelector('[data-testid=guide-now]');
    log.push(`offline: wznowienie z biblioteki → ${await route()} | ${await badge()}`);
    offline = false;

    // Do końca gry: ostatni krok → Arkusz Punktów.
    let guard = 0;
    while ((await p.getAttribute('[data-testid=guide-now]', 'data-step')) !== 'koniec_gry' && guard++ < 20) await done();
    log.push(`koniec gry: ${await badge()} | przycisk: ${await text('[data-testid=guide-done]')} | Oceania w szczegółach: ${await p.locator('[data-testid=guide-details-toggle]').count()}`);
    await done();
    await p.waitForSelector('.page.play');
    log.push(`→ ${await route()} | finished: ${await p.evaluate(() => window.__app.match.guide_state.finished)}`);

    // ================= Azul =================
    await newMatch('azul');
    for (let i = 0; i < 3; i++) await done();
    log.push(`Azul: ${await badge()} | „${await title()}” | kafelki: ${await p.$$eval('[data-action]', (b) => b.map((x) => x.textContent).join(' | '))}`);
    await done();
    log.push(`Azul: ${await badge()} | przykład: ${await text('[data-testid=guide-example]')}`);
    await done();
    log.push(`Azul: ${await badge()} | „${(await text('.g-now .g-desc'))}” | przyciski: ${await p.$$eval('.g-done-row button', (b) => b.map((x) => x.textContent).join(' | '))}`);
    await shot('57-azul-sprawdzenie');
    await p.click('[data-testid=guide-repeat]');
    log.push(`Nie — następna runda → ${await badge()} | „${await title()}” | roundCounter ${await p.evaluate(() => window.__app.match.guide_state.roundCounter)}`);
    await done();
    await done();
    log.push(`Azul runda 2: ${await badge()}`);
    log.push('głos „nie”: ' + (await say('nie')) + ` → ${await badge()}`);
    await done();
    await done();
    await p.click('[data-testid=guide-done]');
    await p.waitForSelector('.page.play');
    log.push(`Tak — przejdź do Arkusza Punktów → ${await route()} | wznów z biblioteki → ${await p.evaluate(() => { const a = window.__app; return a.match.guide_state.finished ? 'arkusz' : 'przewodnik'; })}`);
    await p.click('[data-testid=back-to-guide]');
    await p.waitForSelector('[data-testid=guide-now]');
    log.push(`powrót po końcu: ${await text('[data-testid=guide-open-sheet]')} | Cofnij dostępne: ${await p.locator('[data-testid=guide-undo]').count()}`);
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await shot('99-blad-przewodnik');
  }
  log.push('natywne okna (confirm/alert): ' + JSON.stringify(nativeDialogs));
  log.push('błędy konsoli: ' + JSON.stringify(errors.filter((e) => !/internetdisconnected|Failed to load resource/.test(e))));
  await ctx.close();
  return log.join('\n');
}
