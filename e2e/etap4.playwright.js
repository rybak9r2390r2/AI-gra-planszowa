// E2E Etapu 4: dyktowanie (atrapa SpeechRecognition) z żółtym podglądem → partie → statystyki →
// karta podium PNG → udostępnianie (link + QR + .json) → kopia zapasowa bez klucza API →
// import linku i kopii na „drugim telefonie” (nowy kontekst) ze scalaniem.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const browser = page.context().browser();
  const makeCtx = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
    await ctx.route('http://localhost:8765/**', async (route) => {
      let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
      if (path.endsWith('/')) path += 'index.html';
      try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
      catch { await route.fulfill({ status: 404, body: 'nf' }); }
    });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8765' });
    // Atrapa Web Speech API: test podaje warianty rozpoznania przez window.__say([...]).
    await ctx.addInitScript(() => {
      class FakeRecognition {
        constructor() { this.onresult = null; this.onerror = null; this.onend = null; }
        start() { window.__rec = this; }
        stop() { this.onend && this.onend(); }
        abort() { this.onend && this.onend(); }
      }
      window.SpeechRecognition = FakeRecognition;
      window.__say = (alts) => {
        const r = window.__rec;
        const result = Object.assign(alts.map((t) => ({ transcript: t })), { isFinal: true });
        r.onresult && r.onresult({ resultIndex: 0, results: [result] });
        r.onend && r.onend();
      };
    });
    return ctx;
  };
  const log = [];
  const errors = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('dialog', (d) => d.accept());
  };
  const readDownload = async (p, click) => {
    const [dl] = await Promise.all([p.waitForEvent('download'), click()]);
    const path = `/projects/sandbox/.kiro/artifacts/screenshots/dl-${dl.suggestedFilename()}`;
    await dl.saveAs(path);
    return { name: dl.suggestedFilename(), path };
  };
  const totals = (p) => p.evaluate(() => { const a = window.__app; return Object.fromEntries(a.match.players.map((pl) => [pl.name, a.result.totals[pl.id]])); });

  const A = await makeCtx();
  const p = await A.newPage();
  watch(p);
  let backupPath = '';
  let shareLink = '';
  try {
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('[data-game]');
    await p.evaluate(() => window.__app.db.saveAiSettings({ gemini_api_key: 'AIzaSEKRET-A', gemini_model: 'gemini-flash-latest', economy_mode: true }));

    // --- 1. Dyktowanie w Na Skrzydłach ---
    await p.click('[data-game="wingspan-base"]');
    const inputs = p.locator('.player-input input');
    await inputs.nth(0).fill('Ala'); await inputs.nth(1).fill('Bob');
    await p.click('[data-testid=start]');
    await p.waitForSelector('[data-testid=mic]');
    log.push('mikrofon widoczny (atrapa API): ' + (await p.locator('[data-testid=mic]').count()));
    await p.click('[data-testid=mic]');
    await p.waitForSelector('[data-testid=voice-bar]');
    log.push('pasek w trakcie: ' + (await p.textContent('[data-testid=voice-bar]')).slice(0, 30));
    await p.evaluate(() => window.__say(['Ala czternaście', 'ala 40']));
    await p.waitForSelector('[data-testid=voice-preview]');
    log.push('podgląd: ' + (await p.textContent('[data-testid=voice-preview]')) + ' | przed zatwierdzeniem: ' + JSON.stringify(await totals(p)));
    await p.click('[data-testid=voice-confirm]');
    await p.click('[data-testid=mic]');
    await p.evaluate(() => window.__say(['Ala 7']));
    await p.click('[data-testid=voice-confirm]');
    log.push('Ala ptaki po dwóch wpisach (14 + 7): ' + (await p.locator('[data-player="Ala"] .summary').textContent()) + ' → ' + JSON.stringify(await totals(p)));
    await p.click('[data-testid=mic]');
    await p.evaluate(() => window.__say(['Bob jaja dwanaście']));
    await p.click('[data-testid=voice-confirm]');
    await p.click('[data-testid=mic]');
    await p.evaluate(() => window.__say(['Bartek trzy']));
    await p.waitForSelector('[data-testid=voice-error]');
    log.push('nieznany gracz → ' + (await p.textContent('[data-testid=voice-error]')));
    await p.click('[data-testid=mic]');
    await p.evaluate(() => window.__say(['Bob cele końca rund pięć']));
    await p.waitForSelector('[data-testid=voice-error]');
    log.push('rundy → ' + (await p.textContent('[data-testid=voice-error]')));
    await p.click('[data-testid=mic]');
    await p.evaluate(() => window.__say(['Bob ptaki 30']));
    await p.waitForSelector('[data-testid=voice-preview]');
    await p.click('.voice-bar button:has-text("Odrzuć")');
    log.push('po odrzuceniu: ' + JSON.stringify(await totals(p)) + ', pasek: ' + (await p.locator('[data-testid=voice-bar]').count()));
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/20-dyktowanie.png' });
    await p.click('[data-testid=reveal]');
    await p.waitForSelector('[data-testid=podium]');
    await p.click('[data-testid=finish]');
    await p.waitForSelector('text=Zagraj ponownie');

    // --- 2. Karta podium PNG ---
    await p.click('[data-testid=podium-card]');
    await p.waitForSelector('[data-testid=podium-img]');
    const img = await p.evaluate(async () => { const i = document.querySelector('[data-testid=podium-img]'); await i.decode(); return [i.naturalWidth, i.naturalHeight]; });
    const png = await readDownload(p, () => p.click('[data-testid=podium-download]'));
    const sig = await p.evaluate(async (blobUrl) => { const b = await (await fetch(blobUrl)).arrayBuffer(); return [...new Uint8Array(b).slice(0, 8)].join(','); }, await p.getAttribute('[data-testid=podium-img]', 'src'));
    log.push(`karta: ${img.join('×')}, plik ${png.name}, sygnatura PNG: ${sig === '137,80,78,71,13,10,26,10'}`);
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/21-wyniki-karta.png', fullPage: true });

    // --- 3. Druga partia i statystyki ---
    await p.goto('http://localhost:8765/#/new/wingspan-base');
    await p.waitForSelector('[data-testid=start]');
    await inputs.nth(0).fill('Ala'); await inputs.nth(1).fill('Cyd');
    await p.click('[data-testid=start]');
    await p.waitForSelector('[data-testid=mic]');
    await p.click('[data-testid=mic]');
    await p.evaluate(() => window.__say(['Cyd 50']));
    await p.click('[data-testid=voice-confirm]');
    await p.click('[data-testid=reveal]');
    await p.click('[data-testid=finish]');
    await p.waitForSelector('text=Zagraj ponownie');
    await p.goto('http://localhost:8765/#/stats');
    await p.waitForSelector('[data-testid=stat-matches]');
    const rows = await p.$$eval('[data-testid=stats-players] tbody tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent).join(' ')));
    log.push('statystyki: partie=' + (await p.textContent('[data-testid=stat-matches]')) + ' | ' + rows.join(' / '));
    await p.selectOption('select[aria-label="Gracz"]', 'Cyd');
    log.push('filtr Cyd: partie=' + (await p.textContent('[data-testid=stat-matches]')) + ' | najlepsze: ' + (await p.textContent('[data-testid=top-scores]')).replace(/\s+/g, ' '));
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/22-statystyki.png', fullPage: true });

    // --- 4. Udostępnianie Azula (zmienionego) ---
    await p.goto('http://localhost:8765/#/edit/game/azul');
    await p.waitForSelector('[data-testid=meta-title]');
    await p.fill('[data-testid=meta-title]', 'Azul (domowe)');
    await p.locator('[data-testid=meta-title]').press('Tab');
    await p.click('[data-testid=save-draft]');
    await p.waitForSelector('[data-testid=share-game]');
    await p.click('[data-testid=share-game]');
    await p.waitForSelector('[data-testid=qr] svg');
    shareLink = await p.inputValue('[data-testid=share-link]');
    const qrInfo = await p.evaluate(() => { const svg = document.querySelector('[data-testid=qr] svg'); return { viewBox: svg.getAttribute('viewBox'), modules: (svg.querySelector('path').getAttribute('d').match(/h1v1h-1z/g) || []).length }; });
    log.push(`link: ${shareLink.length} znaków, prefiks ok: ${shareLink.startsWith('http://localhost:8765/#import=1')} | QR viewBox ${qrInfo.viewBox}, ciemnych modułów ${qrInfo.modules}`);
    await p.click('[data-testid=copy-link]');
    log.push('link w schowku: ' + ((await p.evaluate(() => navigator.clipboard.readText())) === shareLink));
    const gameJson = await readDownload(p, () => p.click('[data-testid=download-json]'));
    log.push('plik gry: ' + gameJson.name);
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/23-udostepnianie.png', fullPage: true });

    // --- 5. Kopia zapasowa ---
    await p.goto('http://localhost:8765/#/');
    await p.waitForSelector('[data-testid=export-backup]');
    const backup = await readDownload(p, () => p.click('[data-testid=export-backup]'));
    backupPath = backup.path;
    log.push('kopia: ' + backup.name);
  } catch (e) {
    log.push('BŁĄD (A): ' + e.message.split('\n')[0]);
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/99-blad-etap4.png', fullPage: true });
  }

  // --- 6. Drugi telefon: link, potem kopia zapasowa ---
  const B = await makeCtx();
  const q = await B.newPage();
  watch(q);
  try {
    await q.goto('http://localhost:8765/');
    await q.waitForSelector('[data-game]');
    await q.goto(shareLink);
    await q.waitForSelector('[data-testid=do-import]');
    log.push('B: adres po wejściu z linku: ' + q.url().replace('http://localhost:8765/', ''));
    log.push('B: plan z linku: ' + (await q.$$eval('[data-merge]', (els) => els.map((e) => e.dataset.merge + '=' + e.querySelector('.badge-status').textContent).join(', '))));
    await q.selectOption('[data-merge="game:azul"] select', 'overwrite');
    await q.click('[data-testid=do-import]');
    await q.waitForSelector('[data-testid=share-game]');
    log.push('B: po imporcie linku: ' + (await q.textContent('header h1')) + ' | ' + (await q.textContent('[data-testid=toast]')));

    await q.goto('http://localhost:8765/#/import-data');
    await q.setInputFiles('[data-testid=import-file]', backupPath);
    await q.waitForSelector('[data-testid=do-import]');
    const plan = await q.$$eval('[data-merge]', (els) => els.map((e) => e.querySelector('.badge-status').textContent));
    const count = (s) => plan.filter((x) => x === s).length;
    log.push(`B: plan kopii: nowe ${count('nowe')}, już masz ${count('już masz')}, różni się ${count('różni się')}`);
    await q.click('[data-testid=do-import]');
    await q.waitForSelector('[data-game]');
    log.push('B: ' + (await q.textContent('[data-testid=toast]')));
    await q.goto('http://localhost:8765/#/stats');
    await q.waitForSelector('[data-testid=stat-matches]');
    log.push('B: statystyki po imporcie: partie=' + (await q.textContent('[data-testid=stat-matches]')));
    const keyB = await q.evaluate(async () => (await window.__app.db.getAiSettings()).gemini_api_key);
    log.push('B: klucz API przeniesiony: ' + (keyB !== ''));
    await q.goto('http://localhost:8765/#/import-data');
    await q.setInputFiles('[data-testid=import-file]', backupPath);
    await q.waitForSelector('[data-testid=do-import]');
    log.push('B: ponowny import tej samej kopii: ' + (await q.textContent('[data-testid=do-import]')));
    await q.click('summary:has-text("Inny plik lub link")');
    await q.fill('[data-testid=import-link]', 'https://x.pl/#import=1zepsuty');
    await q.click('button:has-text("Wczytaj")');
    await q.waitForSelector('[data-testid=import-error]');
    log.push('B: zepsuty link → ' + (await q.textContent('[data-testid=import-error]')));
  } catch (e) {
    log.push('BŁĄD (B): ' + e.message.split('\n')[0]);
    await q.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/99-blad-etap4-b.png', fullPage: true });
  }
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await A.close();
  await B.close();
  return log.join('\n') + '\nBACKUP=' + backupPath;
}
