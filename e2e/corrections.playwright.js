// E2E: ręczna poprawka w arkuszu przetrwa powrót z Asystenta, konflikt pyta o wybór, a „nie” w komendzie nic nie klika.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const log = [];
  const errors = [];
  await ctx.route('http://localhost:8765/**', async (route) => {
    let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
    if (path.endsWith('/')) path += 'index.html';
    try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
    catch { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const check = (name, ok) => log.push(`${ok ? 'ok' : 'BŁĄD'}: ${name}`);
  const eggs = () => p.evaluate(() => { const m = window.__app.match; return m.inputs[m.players[0].id].eggs; });
  const add = (n) => p.evaluate((d) => { const a = window.__app; a.flowEvent({ type: 'ADJUST_VAR', varId: 'jaja', delta: d, playerId: a.match.players[0].id }); }, n);
  const fix = (n) => p.evaluate((v) => { const a = window.__app; const id = a.match.players[0].id; a.update((m) => ({ ...m, inputs: { ...m.inputs, [id]: { ...m.inputs[id], eggs: v } } })); }, n);
  const toSheet = () => p.click('nav >> text=Arkusz');
  const back = async () => { await p.click('[data-testid=back-to-assistant]'); await p.waitForSelector('.flow-now'); };
  try {
    await p.goto('http://localhost:8765/#/new/wingspan-base');
    await p.waitForSelector('[data-testid=start-assistant]');
    await p.locator('.player-input input').nth(0).fill('Ania');
    await p.locator('.player-input input').nth(1).fill('Bartek');
    await p.click('[data-testid=start-assistant]');
    await p.waitForSelector('.flow-now');
    const events = () => p.evaluate(() => window.__app.match.flow_state.events.length);
    await add(5);
    const before = await events();
    for (const t of ['nie cofaj', 'jeszcze nie gotowe']) await p.evaluate((x) => window.__app.handleFlowUtterance(['gotowe', x]), t);
    check('„nie cofaj” i „jeszcze nie gotowe” nic nie zmieniają', (await events()) === before);
    await toSheet();
    await p.waitForSelector('[data-testid=back-to-assistant]');
    check('arkusz dostał 5 jaj', (await eggs()) === 5);
    await fix(7);
    await back();
    await toSheet();
    await p.waitForSelector('[data-testid=back-to-assistant]');
    check('poprawka 7 została', (await eggs()) === 7);
    await back();
    await add(1);
    await toSheet();
    await p.waitForSelector('dialog[open], [role=dialog]');
    log.push('pytanie: ' + (await p.locator('dialog').innerText()).replace(/\n+/g, ' / '));
    await p.screenshot({ path: '/projects/sandbox/.kiro/artifacts/screenshots/48-konflikt.png' });
    await p.click('dialog >> text=Weź z Asystenta');
    await p.waitForSelector('[data-testid=back-to-assistant]');
    check('po wyborze Asystenta 6', (await eggs()) === 6);
    await p.reload();
    await p.waitForSelector('[data-testid=back-to-assistant]');
    check('6 zapisane po przeładowaniu', (await eggs()) === 6);
  } catch (e) { errors.push('SCENARIUSZ: ' + e.message.split('\n')[0]); }
  await ctx.close();
  return { log, errors };
}
