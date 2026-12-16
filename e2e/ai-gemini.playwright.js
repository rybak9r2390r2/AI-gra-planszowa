// E2E Etapu 3 (tryb BYOK): klucz w IndexedDB → PDF + zdjęcie (przeskalowane przez canvas) → Gemini
// (przechwycone, bez prawdziwego klucza) → Ekran Weryfikacji → zapis → partia. Plus obsługa błędu 429.
async (page) => {
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const fixtures = '/projects/sandbox/.kiro/artifacts/screenshots';
  await ctx.route('http://localhost:8765/**', async (route) => {
    let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  const seen = [];
  let mode = 'ok';
  const MANIFEST = {
    manifest: {
      meta: { game_id: 'kingdomino', title: 'Kingdomino', players: { min: 2, max: 4 } },
      rules: { win_condition: 'highest', tie_breakers: [{ id: 'largest', label: 'Największa kraina', direction: 'highest' }] },
      rows: [
        { id: 'lands', label: 'Krainy (pola × korony)', module: 'direct_sum', params: { input_mode: 'additive_list' } },
        { id: 'middle', label: 'Zamek w środku', module: 'boolean_bonus', params: { points: 10, exclusive: false } },
        { id: 'complete', label: 'Kompletne królestwo', module: 'boolean_bonus', params: { points: 5, exclusive: false } },
      ],
    },
    ai_audit: { confidence: 0.93, source_citations: [{ row_id: 'middle', page: 1, quote: 'Harmonia Środka: +10 punktów.' }], warnings: [], unmapped_rules: [] },
  };
  await ctx.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const req = route.request();
    seen.push({ url: req.url(), method: req.method(), key: req.headers()['x-goog-api-key'], body: req.postData() });
    if (req.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-pro-latest', supportedGenerationMethods: ['generateContent'] }] }) });
    }
    if (mode === '429') return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Resource has been exhausted' } }) });
    await page.waitForTimeout(300); // opóźnienie, żeby zobaczyć stan „w trakcie”
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(MANIFEST) }] }, finishReason: 'STOP' }] }) });
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const log = [];
  try {
    await p.goto('http://localhost:8765/#/ai/new');
    await p.waitForSelector('[data-testid=game-name]');
    await p.click('.seg-switch .seg >> text=Gemini');
    log.push('bez klucza przycisk zablokowany: ' + (await p.locator('[data-testid=run-gemini]').isDisabled()));
    await p.fill('[data-testid=api-key]', 'AIzaTEST-1234');
    await p.click('[data-testid=save-key]');
    await p.waitForSelector('text=Sprawdź i pobierz modele');
    const stored = await p.evaluate(async () => (await window.__app.db.getAiSettings()));
    const exported = await p.evaluate(async () => JSON.stringify(await window.__app.db.exportSettings()));
    log.push(`klucz w IndexedDB: ${stored.gemini_api_key === 'AIzaTEST-1234'}, w eksporcie: ${exported.includes('AIza')}, pole pokazuje: ${await p.inputValue('[data-testid=api-key]')}`);
    await p.click('text=Sprawdź i pobierz modele');
    await p.waitForSelector('text=/Klucz działa/');
    log.push('sprawdzenie: ' + (await p.textContent('[data-testid=toast]')) + ' | opcje: ' + (await p.$$eval('#gemini-models option', (o) => o.map((x) => x.value).join(','))));

    await p.fill('[data-testid=game-name]', 'Kingdomino');
    await p.setInputFiles('[data-testid=files]', [`${fixtures}/instrukcja.pdf`, `${fixtures}/notes-2400x1800.png`]);
    log.push('pliki: ' + (await p.$$eval('.chips .chip', (els) => els.map((e) => e.textContent).join(' | '))));

    // Błąd 429: czytelny komunikat, bez przejścia dalej
    mode = '429';
    await p.click('[data-testid=run-gemini]');
    await p.waitForSelector('[data-testid=ai-error]');
    log.push('429 → ' + (await p.textContent('[data-testid=ai-error]')).slice(0, 70));

    mode = 'ok';
    await p.click('[data-testid=run-gemini]');
    await p.waitForSelector('text=Gemini czyta instrukcję');
    log.push('w trakcie: spinner + przycisk Przerwij: ' + (await p.locator('text=Przerwij').count()));
    await p.waitForSelector('[data-testid=audit]', { timeout: 15000 });
    log.push('pewność: ' + (await p.textContent('[data-testid=confidence]')) + ' | wiersze: ' + (await p.$$eval('.row-card', (els) => els.map((e) => e.dataset.row).join(','))));

    const call = seen.filter((s) => s.method === 'POST').pop();
    const body = JSON.parse(call.body);
    const parts = body.contents[0].parts;
    const img = parts.find((x) => x.inlineData && x.inlineData.mimeType.startsWith('image/'));
    // Dekodowanie w przeglądarce (środowisko skryptu Playwright nie ma Buffer).
    const info = await p.evaluate(async ([imgB64, pdfB64]) => {
      const img = new Image();
      img.src = 'data:image/jpeg;base64,' + imgB64;
      await img.decode();
      return { w: img.naturalWidth, h: img.naturalHeight, kb: Math.round((atob(imgB64).length) / 1024), pdfOk: atob(pdfB64).startsWith('%PDF-1.4') };
    }, [img.inlineData.data, parts[0].inlineData.data]);
    log.push(`URL: ${call.url.replace('https://generativelanguage.googleapis.com', '')} | klucz w nagłówku: ${call.key === 'AIzaTEST-1234'} | klucz w URL: ${call.url.includes('AIza')}`);
    log.push(`części: ${parts.map((x) => (x.inlineData ? x.inlineData.mimeType : 'text')).join(', ')} | responseMimeType: ${body.generationConfig.responseMimeType}`);
    log.push(`PDF nietknięty: ${info.pdfOk} | zdjęcie 2400×1800 PNG 1.4 MB → ${img.inlineData.mimeType} ${info.w}×${info.h}, ${info.kb} KB`);
    log.push('prompt zawiera nazwę gry i informację o załącznikach: ' + (parts[2].text.includes('Gra: Kingdomino') && parts[2].text.includes('jest dołączona')));

    await p.click('[data-testid=save-draft]');
    await p.waitForSelector('[data-testid=add-patch]');
    await p.click('text=▶ Nowa partia');
    const inputs = p.locator('.player-input input');
    await inputs.nth(0).fill('Ala'); await inputs.nth(1).fill('Bob');
    await p.click('[data-testid=start]');
    await p.waitForSelector('.page.play');
    if ((await p.locator('.sheet-table').count()) === 0) await p.click('.seg-switch .seg >> text=Tabela');
    await p.click('[data-cell="Ala:lands"]');
    for (const k of ['1', '2']) await p.click(`.sheet .key[data-key="${k}"]`);
    await p.click('[data-testid=add-entry]');
    await p.click('.sheet .key[data-key="6"]');
    await p.click('[data-testid=done]');
    await p.click('[data-cell="Ala:middle"]'); await p.click('.sheet .toggle'); await p.click('[data-testid=done]');
    await p.click('[data-cell="Bob:lands"]'); for (const k of ['2', '8']) await p.click(`.sheet .key[data-key="${k}"]`); await p.click('[data-testid=done]');
    const totals = await p.evaluate(() => { const a = window.__app; return Object.fromEntries(a.match.players.map((pl) => [pl.name, a.result.totals[pl.id]])); });
    log.push('partia Kingdomino (oczek. Ala 12+6+10=28, Bob 28) → remis: ' + JSON.stringify(totals));
    await p.click('[data-testid=reveal]');
    await p.waitForSelector('[data-tb]');
    log.push('ekran remisu pyta o: ' + (await p.textContent('[data-tb] h2')));
    const sw = await p.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url); return out.filter((u) => /googleapis/.test(u)).length; });
    log.push('odpowiedzi Gemini w cache Service Workera: ' + sw);
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await p.screenshot({ path: `${fixtures}/99-blad-gemini.png`, fullPage: true });
  }
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await ctx.close();
  return log.join('\n');
}
