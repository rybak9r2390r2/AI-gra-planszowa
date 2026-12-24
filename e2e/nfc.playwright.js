// E2E testu NFC (#/nfc) z atrapą NDEFReader: odmowa zgody, start, nowa i znana naklejka, nieudany
// odczyt, kopiowanie wyniku, wyłączenie czytnika po wyjściu oraz przeglądarka bez Web NFC.
// Prawdziwe naklejki sprawdza się na telefonie: Chrome na Androidzie, adres https.
async (page) => {
  const root = '/projects/sandbox/AI-gra-planszowa/dist';
  const shot = (p, n) => p.screenshot({ path: `/projects/sandbox/.kiro/artifacts/screenshots/${n}.png`, fullPage: true });
  const browser = page.context().browser();
  const log = [];
  const errors = [];
  const open = async (withNfc) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('http://localhost:8765/**', async (route) => {
      let path = route.request().url().replace('http://localhost:8765', '').split('?')[0].split('#')[0];
      if (path.endsWith('/')) path += 'index.html';
      try { await route.fulfill({ path: root + path, headers: { 'cache-control': 'no-cache' } }); }
      catch { await route.fulfill({ status: 404, body: 'nf' }); }
    });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8765' });
    // Atrapa Web NFC: __tag(numer) przykłada naklejkę, __badTag() nieczytelną kartę, __nfcFail to błąd startu.
    if (withNfc) {
      await ctx.addInitScript(() => {
        window.__reader = null;
        window.NDEFReader = class {
          async scan({ signal }) {
            if (window.__nfcFail) throw new DOMException('atrapa', window.__nfcFail);
            window.__reader = this;
            signal.addEventListener('abort', () => { window.__reader = null; });
          }
        };
        window.__tag = (serialNumber) => window.__reader?.onreading({ serialNumber, message: { records: [] } });
        window.__badTag = () => window.__reader?.onreadingerror();
      });
    }
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    return p;
  };
  const now = (p) => p.$eval('[data-testid=nfc-now]', (e) => e.innerText.replace(/\n+/g, ' / '));
  let p = await open(true);
  try {
    await p.goto('http://localhost:8765/');
    await p.click('[data-testid=open-nfc]');
    await p.waitForSelector('[data-testid=nfc-start]');
    log.push('start: ' + (await now(p)));
    await p.evaluate(() => { window.__nfcFail = 'NotAllowedError'; });
    await p.click('[data-testid=nfc-start]');
    await p.waitForSelector('.nfc-now.bad');
    log.push('odmowa zgody: ' + (await now(p)) + ' | przycisk: ' + (await p.textContent('[data-testid=nfc-start]')));
    await p.evaluate(() => { window.__nfcFail = ''; });
    await p.click('[data-testid=nfc-start]');
    await p.waitForSelector('.nfc-now.good');
    log.push('po zgodzie: ' + (await now(p)));
    await p.evaluate(() => window.__tag('04:a2:3b:1c:5d:6e:80'));
    log.push('1. przyłożenie: ' + (await now(p)));
    await p.evaluate(() => window.__tag('04:a2:3b:1c:5d:6e:80'));
    log.push('migotanie w tym samym przyłożeniu: ' + (await now(p)));
    await p.waitForTimeout(1100);
    await p.evaluate(() => window.__tag('04:a2:3b:1c:5d:6e:80'));
    log.push('2. przyłożenie: ' + (await now(p)));
    await p.evaluate(() => { for (let i = 1; i < 10; i++) window.__tag(`04:a2:3b:1c:5d:6e:8${i}`); });
    log.push(`10 naklejek → licznik ${await p.textContent('[data-testid=nfc-count]')}, wierszy ${await p.locator('[data-testid=nfc-tags] li').count()}, wyróżniona: ${await p.textContent('.nfc-tags li.on b')}`);
    await p.evaluate(() => window.__badTag());
    log.push('nieczytelna karta: ' + (await now(p)).split(' / ')[0] + ', nieudane: ' + (await p.textContent('[data-testid=nfc-failed]')));
    await shot(p, '30-nfc-wynik');
    await p.click('[data-testid=nfc-copy]');
    await p.waitForSelector('[data-testid=toast]');
    log.push('skopiowano: ' + (await p.evaluate(() => navigator.clipboard.readText())).split('\n').slice(1, 4).join(' | '));
    await p.click('[data-testid=nfc-reset]');
    log.push('licz od nowa: ' + (await now(p)).split(' / ')[0] + ', liczników: ' + (await p.locator('[data-testid=nfc-count]').count()));
    await p.click('.topbar a');
    await p.waitForSelector('[data-game]');
    log.push('po wyjściu czytnik wyłączony: ' + (await p.evaluate(() => window.__reader === null)));
    await p.context().close();

    p = await open(false);
    await p.goto('http://localhost:8765/#/nfc');
    await p.waitForSelector('[data-testid=nfc-copy-address]');
    log.push('bez Web NFC: ' + (await now(p)) + ' | przycisk start: ' + (await p.locator('[data-testid=nfc-start]').count()));
    await p.click('[data-testid=nfc-copy-address]');
    await p.waitForSelector('[data-testid=toast]');
    log.push('skopiowany adres: ' + (await p.evaluate(() => navigator.clipboard.readText())));
  } catch (e) {
    log.push('BŁĄD: ' + e.message.split('\n')[0]);
    await shot(p, '99-blad-nfc');
  }
  log.push('błędy konsoli: ' + JSON.stringify(errors));
  await p.context().close();
  return log.join('\n');
}
