// E2E Etapu 3 (tryb Kopiuj / Wklej): nowa gra z „brudnej” odpowiedzi AI → poprawki na Ekranie
// Weryfikacji → zapis do IndexedDB → nakładka (parser różnicowy) → partia → wynik → edycja i usuwanie.
async (page) => {
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  await ctx.route('http://localhost:8765/**', async (route) => {
    let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8765' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const log = [];
  const shot = (n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png`, fullPage: true });
  const commit = async (locator, value) => { await locator.fill(value); await locator.press('Tab'); };
  const card = (id) => p.locator(`.row-card[data-row="${id}"]`);

  const GAME_RESPONSE = 'Jasne! Oto konfiguracja:\n\n```json\n' + JSON.stringify({
    manifest: {
      meta: { schema_version: '1.0', game_id: 'Splendor', title: 'Splendor', players: { min: 2, max: 4 } },
      rules: { win_condition: 'highest', tie_breakers: [{ id: 'fewer_cards', label: 'Mniej kart rozwoju', direction: 'lowest' }] },
      rows: [
        { id: 'cards', label: 'Karty rozwoju', hint: 'Punkty z kupionych kart.', module: 'direct_sum', params: { input_mode: 'additive_list' } },
        { id: 'nobles', label: 'Arystokraci', module: 'ratio_multiplier', params: { per: 1, points: '2' } },
        { id: 'magic', label: 'Dziwna zasada', module: 'eval_js', params: { code: 'x' } },
      ],
      manual_bonus: { enabled: true, label: 'Korekty ręczne' },
    },
    ai_audit: {
      confidence: 0.72,
      source_citations: [{ row_id: 'nobles', page: 7, quote: 'Każdy arystokrata jest wart 3 punkty prestiżu.' }],
      warnings: ['Nie jestem pewien wartości arystokratów.'],
      unmapped_rules: ['Gra kończy się, gdy ktoś osiągnie 15 punktów.'],
    },
  }, null, 2) + '\n```\n\nMiłej gry!';

  const PATCH_RESPONSE = JSON.stringify({
    patch: {
      patch_id: 'splendor-cities', title: 'Miasta', type: 'expansion', priority: 20, exclusive_group: null,
      operations: {
        add_rows: [{ after_row_id: 'nobles', row: { id: 'cities', label: 'Miasta', module: 'boolean_bonus', params: { points: 5, exclusive: true } } }],
        modify_meta: { players: { max: 4 } },
      },
    },
    ai_audit: { confidence: 0.9, source_citations: [], warnings: [], unmapped_rules: [] },
  });

  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');

    // --- 1. Import nowej gry (Kopiuj / Wklej) ---
    await p.click('[data-testid=add-game]');
    await p.waitForSelector('[data-testid=game-name]');
    await p.fill('[data-testid=game-name]', 'Splendor');
    await p.click('[data-testid=copy-prompt]');
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    log.push(`prompt w schowku: ${clip.length} znaków, ma „Gra: Splendor”: ${clip.includes('Gra: Splendor')}, ma regułę 6: ${clip.includes('ZAKAZ ZGADYWANIA')}`);
    await p.fill('[data-testid=response]', 'to nie jest json');
    await p.click('[data-testid=parse]');
    log.push('błędna odpowiedź → ' + (await p.textContent('[data-testid=ai-error]')));
    await p.fill('[data-testid=response]', GAME_RESPONSE);
    await p.click('[data-testid=parse]');
    await p.waitForSelector('[data-testid=audit]');
    log.push('pewność: ' + (await p.textContent('[data-testid=confidence]')) + ' | zasady poza katalogiem: ' + (await p.locator('[data-testid=unmapped] li').count()));
    log.push('wiersze po sanityzacji: ' + (await p.$$eval('.row-card', (els) => els.map((e) => e.dataset.row + ':' + e.querySelector('[data-testid=row-module]').value).join(', '))));
    log.push('cytat przy arystokratach: ' + (await card('nobles').locator('blockquote').textContent()));
    await shot('10-weryfikacja-przed');

    // --- 2. Poprawki na Ekranie Weryfikacji ---
    await commit(card('nobles').locator('[data-param="points"]'), '3');            // zgodnie z cytatem
    await card('magic').locator('button[aria-label="Usuń wiersz"]').click();       // śmieciowy wiersz
    await p.click('[data-add-module="ratio_multiplier"]');                        // nowy wiersz: żetony
    await commit(card('nowy_wiersz').locator('[data-testid=row-label]'), 'Złote żetony');
    await commit(card('nowy_wiersz').locator('[data-param="per"]'), 'abc');
    log.push('błąd pola: ' + (await card('nowy_wiersz').locator('.error').first().textContent()));
    await commit(card('nowy_wiersz').locator('[data-param="per"]'), '2');
    await card('nowy_wiersz').locator('button[aria-label="W górę"]').click();      // przed arystokratów
    await p.click('text=+ Dodaj kryterium remisu');
    const tb = p.locator('.tb-row[data-tb-index="1"]');
    await commit(tb.locator('input[aria-label="Nazwa kryterium"]'), 'Złote żetony');
    await tb.locator('select[aria-label="Źródło"]').selectOption('nowy_wiersz');
    await tb.locator('select').last().selectOption('input');
    await commit(p.locator('[data-testid=meta-title]'), 'Splendor (PL)');
    log.push('kolejność po poprawkach: ' + (await p.$$eval('.row-card', (els) => els.map((e) => e.dataset.row).join(', '))));
    await p.click('summary:has-text("Surowy JSON")');
    const raw = JSON.parse(await p.inputValue('[data-testid=raw-json]'));
    log.push('JSON: per=' + raw.rows[1].params.per + ', nobles.points=' + raw.rows[2].params.points + ', remis2=' + JSON.stringify(raw.rules.tie_breakers[1]));
    await shot('11-weryfikacja-po');
    await p.reload();
    await p.waitForSelector('[data-testid=audit]');
    log.push('szkic po przeładowaniu: ' + (await p.inputValue('[data-testid=meta-title]')));
    await p.click('[data-testid=save-draft]');
    await p.waitForSelector('[data-testid=add-patch]');
    log.push('zapisano, ekran gry: ' + (await p.textContent('header h1')));

    // --- 3. Nakładka (parser różnicowy) ---
    await p.click('[data-testid=add-patch]');
    await p.waitForSelector('[data-testid=patch-name]');
    await p.fill('[data-testid=patch-name]', 'Miasta');
    await p.click('summary:has-text("Pokaż prompt")');
    const patchPrompt = await p.inputValue('[data-testid=prompt]');
    log.push('podgląd promptu ma nazwę nakładki: ' + patchPrompt.includes('Nakładka: Miasta'));
    log.push('prompt nakładki zawiera JSON gry: ' + patchPrompt.includes('"game_id": "splendor"') + ', target: ' + patchPrompt.includes('target_game_id = "splendor"'));
    await p.fill('[data-testid=response]', PATCH_RESPONSE);
    await p.click('[data-testid=parse]');
    await p.waitForSelector('[data-testid=patch-title]');
    await commit(p.locator('[data-testid=patch-max]'), '5');                      // poprawka: dodatek dla 5 graczy
    await card('cities').locator('input[type=checkbox]').uncheck();               // premia nie jest wyłączna
    await p.click('summary:has-text("Podgląd arkusza")');
    log.push('podgląd nakładki: ' + (await p.textContent('.preview-rows')).replace(/\s+/g, ' '));
    await p.click('[data-testid=save-draft]');
    await p.waitForSelector('[data-patch-item="splendor-cities"]');
    log.push('nakładki gry: ' + (await p.$$eval('[data-patch-item]', (els) => els.map((e) => e.dataset.patchItem).join(','))));

    // --- 4. Partia z nakładką, 5 graczy ---
    await p.click('text=▶ Nowa partia');
    await p.waitForSelector('[data-testid=start]');
    await p.check('[data-patch="splendor-cities"]');
    const inputs = p.locator('.player-input input');
    while ((await inputs.count()) < 5) await p.click('text=+ Dodaj gracza');
    const names = ['Ala', 'Bob', 'Cyd', 'Dan', 'Ewa'];
    for (let i = 0; i < 5; i++) await inputs.nth(i).fill(names[i]);
    await p.click('[data-testid=start]');
    await p.waitForSelector('.page.play');
    if ((await p.locator('.sheet-table').count()) === 0) await p.click('.seg-switch .seg >> text=Tabela');
    const cell = (pl, row) => p.click(`[data-cell="${pl}:${row}"]`);
    const key = (k) => p.click(`.sheet .key[data-key="${k}"]`);
    log.push('wiersze partii: ' + (await p.$$eval('.sheet-table tbody th', (els) => els.map((e) => e.textContent).join(' | '))));
    await cell('Ala', 'cards'); await key('4'); await p.click('[data-testid=add-entry]'); await key('3'); await p.click('[data-testid=done]');
    await cell('Ala', 'nowy_wiersz'); for (let i = 0; i < 5; i++) await p.click('.sheet .stepper .btn >> text=+1'); await p.click('[data-testid=done]');
    await cell('Ala', 'nobles'); await p.click('.sheet .stepper .btn >> text=+1'); await p.click('[data-testid=done]');
    await cell('Bob', 'cards'); await key('1'); await key('2'); await p.click('[data-testid=done]');
    await cell('Bob', 'cities'); await p.click('.sheet .toggle'); await p.click('[data-testid=done]');
    await cell('Cyd', 'cities'); await p.click('.sheet .toggle'); await p.click('[data-testid=done]');
    const totals = await p.evaluate(() => { const a = window.__app; return Object.fromEntries(a.match.players.map((pl) => [pl.name, a.result.totals[pl.id]])); });
    // Ala: 7 + floor(5/2)*1=2 + 3 = 12; Bob: 12 + 5 = 17; Cyd: 5
    log.push('sumy (oczek. Ala 12, Bob 17, Cyd 5): ' + JSON.stringify(totals));
    await p.click('[data-testid=reveal]');
    await p.waitForSelector('[data-testid=podium]');
    await p.click('[data-testid=finish]');
    await p.waitForSelector('text=Zagraj ponownie');
    log.push('podium: ' + (await p.$$eval('[data-place]', (els) => els.map((e) => e.textContent).join(' | '))));

    // --- 5. Edycja szablonu z Biblioteki i usuwanie ---
    await p.goto('http://localhost:8765/#/game/splendor');
    await p.click('[data-testid=edit-game]');
    await p.waitForSelector('.row-card');
    log.push('edycja: audyt bez paska pewności: ' + ((await p.locator('[data-testid=confidence]').count()) === 0));
    await commit(card('nobles').locator('[data-param="points"]'), '4');
    await p.click('[data-testid=save-draft]');
    await p.waitForSelector('[data-testid=add-patch]');
    const stored = await p.evaluate(async () => (await window.__app.db.getGame('splendor')).rows.find((r) => r.id === 'nobles').params.points);
    const histPts = await p.evaluate(async () => (await window.__app.db.listMatches()).find((m) => m.game_id === 'splendor').manifest_snapshot.rows.find((r) => r.id === 'nobles').params.points);
    log.push(`szablon po edycji: nobles.points=${stored}; historia (migawka): ${histPts}`);
    await p.locator('[data-patch-item="splendor-cities"] button:has-text("Usuń")').click();
    await p.click('[data-testid=dialog-ok]'); // okno <dialog> zamiast confirm()
    await p.waitForSelector('text=Brak nakładek.');
    await p.click('[data-testid=delete-game]');
    log.push('okno usuwania: ' + (await p.textContent('[data-testid=dialog] h2')) + ' / ' + (await p.textContent('[data-testid=dialog-ok]')));
    await p.click('[data-testid=dialog-ok]');
    await p.waitForSelector('[data-game]');
    log.push('gra w bibliotece po usunięciu: ' + (await p.locator('[data-game="splendor"]').count()) + '; historia partii: ' + (await p.locator('section:has(h2:text("Historia")) .card').count()));

    // --- 6. Gra z pakietu: edycja i przywrócenie oryginału ---
    await p.goto('http://localhost:8765/#/edit/game/azul');
    await p.waitForSelector('[data-testid=meta-title]');
    await commit(p.locator('[data-testid=meta-title]'), 'Azul (domowe)');
    await p.click('[data-testid=save-draft]');
    await p.waitForSelector('[data-testid=delete-game]');
    log.push('Azul po edycji: ' + (await p.textContent('header h1')) + ' / ' + (await p.textContent('[data-testid=delete-game]')));
    await p.click('[data-testid=delete-game]');
    await p.click('[data-testid=dialog-ok]');
    await p.waitForFunction(() => document.querySelector('header h1')?.textContent === 'Azul');
    log.push('po przywróceniu: ' + (await p.textContent('header h1')));
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await shot('99-blad');
  }
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await ctx.close();
  return log.join('\n');
}
