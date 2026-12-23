/* End-to-end tests. Usage: npx vite build --mode test --outDir /tmp/testbuild && node tests/run.cjs /tmp/testbuild/index.html */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs');
const html = fs.readFileSync(process.argv[2]);
let page, origin, passed = 0;
const failed = [], errors = [];

const st = (fn, arg) => page.evaluate(fn, arg);
const px = (x, y) => st(([x, y]) => { const c = ps.engine.composite(); return Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data); }, [x, y]);
const near = (a, b, t = 3) => a.every((v, i) => Math.abs(v - b[i]) <= t);
const eq = (a, b, m, t) => { if (!near(a, b, t)) throw new Error(`${m}: got ${a} want ${b}`); };
const ok = (c, m) => { if (!c) throw new Error(m); };
const frame = () => st(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function at(x, y) {
  await frame();
  return st(([x, y]) => { const r = document.querySelector('#viewport').getBoundingClientRect(), v = ps.engine.view; return [r.left + v.x + x * v.scale, r.top + v.y + y * v.scale]; }, [x, y]);
}
async function drag(a, b, mods = [], steps = 8) {
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.move(...await at(...a)); await page.mouse.down();
  await page.mouse.move(...await at(...b), { steps }); await page.mouse.up();
  for (const m of mods) await page.keyboard.up(m);
}
async function click(x, y, opts) { await page.mouse.click(...await at(x, y), opts); }
const key = (k) => page.keyboard.press(k);
const opt = (o) => st((o) => { for (const k in o) ps.store.getState().setOpt(k, o[k]); }, o);
const colors = (fg, bg) => st(([f, b]) => { ps.store.getState().setColor('fg', f); ps.store.getState().setColor('bg', b); }, [fg, bg]);
const doc = () => st(() => { const d = ps.store.getState().doc; return { w: d.width, h: d.height, n: d.layers.length, names: d.layers.map((l) => l.name), types: d.layers.map((l) => l.type), sel: d.selection && d.selection.bounds, idx: ps.store.getState().index }; });
const menu = async (m, item) => { await page.getByRole('button', { name: m, exact: true }).click(); await page.getByRole('button', { name: item }).first().click(); };

async function fresh(w = 200, h = 200) {
  await page.goto(origin); await page.waitForFunction(() => window.ps && ps.store.getState().doc);
  await menu('File', /New Canvas/);
  await page.locator('#w').fill(String(w)); await page.locator('#h').fill(String(h));
  await page.getByRole('button', { name: 'Create' }).click();
  await frame();
  await st(() => ps.engine.zoomTo(2));
  await colors('#ff0000', '#0000ff');
}
async function test(name, fn) {
  try { errors.length = 0; await fresh(); await fn(); ok(!errors.length, 'page errors: ' + errors.join('; ')); passed++; }
  catch (e) { failed.push(`${name}: ${e.message.split('\n')[0]}`); }
}
const W = [255, 255, 255, 255], R = [255, 0, 0, 255], B = [0, 0, 255, 255], K = [0, 0, 0, 255];
const hard = () => opt({ size: 20, hardness: 100, opacity: 100, flow: 100 });

(async () => {
  const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  page = await context.newPage();
  await page.addInitScript(() => { delete window.showSaveFilePicker; });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());

  await test('brush, undo, redo, history', async () => {
    await key('b'); await hard(); await drag([20, 100], [180, 100], [], 2);
    eq(await px(100, 100), R, 'stroke'); eq(await px(57, 100), R, 'continuous'); eq(await px(100, 130), W, 'outside');
    await key('Control+z'); eq(await px(100, 100), W, 'undo');
    await key('Control+Shift+z'); eq(await px(100, 100), R, 'redo');
    await page.getByTestId('history').first().click(); eq(await px(100, 100), W, 'history jump');
  });
  await test('brush opacity does not build up inside one stroke', async () => {
    await key('b'); await hard(); await opt({ opacity: 50 });
    await page.mouse.move(...await at(50, 50)); await page.mouse.down();
    for (const p of [[150, 50], [50, 50], [150, 50]]) await page.mouse.move(...await at(...p), { steps: 4 });
    await page.mouse.up();
    eq(await px(100, 50), [255, 127, 127, 255], '50%', 4);
  });
  await test('eraser', async () => {
    await key('e'); await hard(); await drag([20, 100], [180, 100]);
    ok((await px(100, 100))[3] === 0, 'not transparent');
  });
  await test('eyedropper, D, X, brush size keys', async () => {
    await key('i'); await colors('#123456', '#0000ff'); await click(10, 10);
    ok(await st(() => ps.store.getState().fg) === '#ffffff', 'sample');
    await key('d'); await key('x'); ok(await st(() => ps.store.getState().fg) === '#ffffff', 'swap');
    await key('b'); await key(']'); ok(await st(() => ps.store.getState().opts.size) === 35, 'size');
  });
  await test('marquee clips painting, deselect, inverse', async () => {
    await key('m'); await drag([50, 50], [150, 150]);
    ok((await doc()).sel.w === 100, 'sel width');
    await key('b'); await hard(); await drag([10, 100], [190, 100]);
    eq(await px(100, 100), R, 'inside'); eq(await px(20, 100), W, 'outside');
    await key('Control+Shift+I'); await drag([10, 60], [190, 60]);
    eq(await px(100, 60), W, 'inverse inside'); eq(await px(20, 60), R, 'inverse outside');
    await key('Control+d'); ok(!(await doc()).sel, 'deselect');
  });
  await test('select all, fill, clear, add/subtract', async () => {
    await key('Control+a'); await key('Alt+Backspace'); eq(await px(5, 5), R, 'fill fg');
    await key('Control+Backspace'); eq(await px(5, 5), B, 'fill bg');
    await key('Control+d'); await key('m'); await drag([10, 10], [50, 50]); await drag([100, 100], [150, 150], ['Shift']);
    ok((await doc()).sel.w === 140, 'add');
    await drag([90, 90], [160, 160], ['Alt']); ok((await doc()).sel.w === 40, 'subtract');
    await key('Delete'); ok((await px(20, 20))[3] === 0, 'clear'); eq(await px(120, 120), B, 'unselected kept');
  });
  await test('ellipse marquee, lasso, polygon lasso', async () => {
    await key('m'); await key('Shift+M'); await drag([50, 50], [150, 150]); await key('Alt+Backspace');
    eq(await px(100, 100), R, 'centre'); eq(await px(55, 55), W, 'corner');
    await key('Control+d'); await key('l');
    await page.mouse.move(...await at(10, 10)); await page.mouse.down();
    for (const p of [[60, 10], [60, 60], [10, 60]]) await page.mouse.move(...await at(...p), { steps: 3 });
    await page.mouse.up(); ok((await doc()).sel.w === 50, 'lasso');
    await key('Control+d'); await opt({ lasso: 'polygon' });
    for (const p of [[20, 20], [80, 20], [80, 90]]) await click(...p);
    await key('Enter'); ok((await doc()).sel && (await doc()).sel.h === 70, 'polygon');
  });
  await test('magic wand and paint bucket', async () => {
    await key('m'); await drag([50, 50], [100, 100]); await key('Alt+Backspace'); await key('Control+d');
    await key('w'); await click(70, 70); ok((await doc()).sel.w === 50, 'wand');
    await key('Control+d'); await key('g'); await colors('#00ff00', '#0000ff'); await click(10, 10);
    eq(await px(150, 150), [0, 255, 0, 255], 'outer filled'); eq(await px(70, 70), R, 'inner kept');
  });
  await test('gradient', async () => {
    await key('g'); await opt({ fillMode: 'gradient' }); await drag([0, 100], [199, 100]);
    eq(await px(1, 50), R, 'start', 8); eq(await px(198, 50), B, 'end', 8);
  });
  await test('shapes each make a layer', async () => {
    await key('u'); await drag([20, 20], [80, 80]); eq(await px(50, 50), R, 'rect');
    await opt({ shape: 'ellipse' }); await drag([100, 100], [180, 180]); eq(await px(140, 140), R, 'ellipse');
    await opt({ shape: 'line', strokeWidth: 6 }); await drag([10, 190], [90, 190]); eq(await px(50, 190), R, 'line');
    await opt({ shape: 'polygon' }); await drag([150, 50], [150, 20]); eq(await px(150, 50), R, 'polygon');
    ok((await doc()).n === 5, 'layer count');
  });
  await test('text: create, edit, style, empty discarded, rasterize', async () => {
    await key('t'); await opt({ fontSize: 40 }); await click(20, 100);
    await page.getByLabel('Layer text').fill('Hi there'); await page.getByRole('button', { name: 'Done' }).click();
    ok((await doc()).types[1] === 'text', 'text layer');
    const ink = () => st(() => { const d = ps.engine.composite().getContext('2d').getImageData(0, 0, 200, 200).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60) n++; return n; });
    ok(await ink() > 100, 'ink');
    await page.getByRole('button', { name: 'B', exact: true }).click(); ok(await st(() => ps.store.getState().doc.layers[1].text.bold), 'bold');
    await click(40, 100); ok(await page.getByLabel('Layer text').inputValue() === 'Hi there', 'reopen');
    await page.keyboard.press('Escape');
    await click(100, 180); await key('Control+Enter'); ok((await doc()).n === 2, 'empty discarded');
    await key('b'); const i = (await doc()).idx; await drag([10, 10], [50, 10]); ok((await doc()).idx === i, 'painted on text layer');
    await menu('Layer', 'Rasterize'); ok((await doc()).types[1] === 'raster', 'raster');
    ok(await ink() > 100, 'ink after rasterize');
  });
  await test('layers: add, hide, opacity, blend, lock, delete', async () => {
    await page.getByRole('button', { name: 'New layer', exact: true }).click(); await key('Alt+Backspace'); eq(await px(9, 9), R, 'top');
    await page.getByLabel('Opacity % value').fill('50'); await page.getByLabel('Opacity % value').press('Enter'); eq(await px(9, 9), [255, 127, 127, 255], 'opacity');
    await page.getByLabel('Opacity % value').fill('100'); await page.getByLabel('Opacity % value').press('Enter');
    await st(() => document.activeElement.blur());
    await key('Control+d');
    await page.getByTestId('layer').nth(1).click(); await colors('#00ff00', '#0000ff'); await key('Alt+Backspace'); eq(await px(9, 9), R, 'below is covered');
    await page.getByTestId('layer').nth(0).click(); await page.getByLabel('Blend mode').selectOption('multiply'); eq(await px(9, 9), K, 'multiply red*green');
    await page.getByLabel('Blend mode').selectOption('screen'); eq(await px(9, 9), [255, 255, 0, 255], 'screen');
    await page.getByLabel('Blend mode').selectOption('difference'); eq(await px(9, 9), [255, 255, 0, 255], 'difference');
    await page.getByLabel('Hide layer').first().click(); eq(await px(9, 9), [0, 255, 0, 255], 'hidden');
    await page.getByLabel('Show layer').click(); await page.getByLabel('Unlock layer').or(page.getByLabel('Lock layer')).first().click();
    await page.getByLabel('Delete layer').click(); ok((await doc()).n === 2, 'locked deleted');
    await page.getByLabel('Unlock layer').click(); await page.getByLabel('Delete layer').click(); ok((await doc()).n === 1, 'delete');
    await page.getByLabel('Delete layer').click(); ok((await doc()).n === 1, 'last layer kept');
  });
  await test('reorder, duplicate, merge down, flatten', async () => {
    await key('Control+Shift+N'); await key('Alt+Backspace');
    await key('Control+Shift+N'); await colors('#00ff00', '#0000ff'); await key('Alt+Backspace'); eq(await px(9, 9), [0, 255, 0, 255], 'top');
    await page.getByTestId('layer').nth(0).dragTo(page.getByTestId('layer').nth(1)); eq(await px(9, 9), R, 'reordered');
    await key('Control+['); await key('Control+]');
    await page.getByLabel('Duplicate layer').click(); ok((await doc()).n === 4, 'dup');
    await key('Control+e'); ok((await doc()).n === 3, 'merge'); 
    await menu('Layer', 'Flatten Image'); ok((await doc()).n === 1, 'flatten');
  });
  await test('clipping mask keeps base transparency', async () => {
    await key('Control+a'); await key('Delete'); await key('m'); await key('Control+d'); await drag([50, 50], [150, 150]); await key('Alt+Backspace');
    await page.getByLabel('Opacity % value').fill('50'); await page.getByLabel('Opacity % value').press('Enter');
    await key('Control+d'); await page.getByLabel('New layer', { exact: true }).click(); await colors('#00ff00', '#000000'); await key('Alt+Backspace');
    await page.getByRole('button', { name: 'Toggle clipping mask' }).click();
    ok((await px(10, 10))[3] === 0, 'outside base'); eq(await px(100, 100), [0, 255, 0, 128], 'inside', 3);
    await page.getByLabel('Blend mode').selectOption('multiply'); ok(Math.abs((await px(100, 100))[3] - 128) <= 2, 'alpha with blend');
  });
  await test('layer mask: add, paint black hides, white reveals, undo, apply', async () => {
    await page.getByLabel('Add layer mask').click(); await key('b'); await hard(); await colors('#000000', '#ffffff');
    await drag([20, 100], [180, 100]); ok((await px(100, 100))[3] === 0, 'hidden');
    await key('x'); await drag([80, 100], [120, 100]); eq(await px(100, 100), W, 'revealed'); ok((await px(30, 100))[3] === 0, 'rest hidden');
    await key('Control+z'); ok((await px(100, 100))[3] === 0, 'undo');
    await menu('Layer', 'Apply Layer Mask'); ok((await px(100, 100))[3] === 0, 'applied');
  });
  await test('mask from selection', async () => {
    await key('m'); await drag([50, 50], [100, 100]); await page.getByLabel('Add layer mask').click();
    eq(await px(70, 70), W, 'inside'); ok((await px(20, 20))[3] === 0, 'outside');
  });
  await test('move layer, nudge, move selection', async () => {
    await key('u'); await drag([20, 20], [60, 60]); await key('v'); await drag([40, 40], [100, 100]);
    eq(await px(100, 100), R, 'moved'); eq(await px(30, 30), W, 'old spot');
    await key('Shift+ArrowRight'); eq(await px(125, 100), R, 'nudge');
    await key('m'); await drag([90, 80], [115, 120]); await key('v'); await drag([100, 100], [100, 160]);
    eq(await px(100, 160), R, 'sel moved'); eq(await px(100, 100), W, 'hole'); eq(await px(125, 100), R, 'rest');
  });
  await test('free transform scale, rotate, cancel', async () => {
    await key('u'); await drag([50, 50], [100, 100]); await key('Control+t'); await drag([100, 100], [150, 150]); await key('Enter');
    eq(await px(140, 140), R, 'scaled'); 
    await key('Control+t'); await drag([150, 150], [180, 180]); await key('Escape'); eq(await px(165, 165), W, 'cancelled');
    await key('Control+t'); await drag([170, 100], [100, 170], ['Shift']); await key('Enter'); eq(await px(100, 100), R, 'rotated centre');
    ok((await st(() => ps.engine.session)) === null, 'session ended');
  });
  await test('undo during transform cancels it', async () => {
    await key('u'); await drag([50, 50], [100, 100]); await key('Control+t'); await drag([75, 75], [120, 120]); await key('Control+z');
    eq(await px(55, 55), R, 'original'); ok((await doc()).n === 2, 'layer kept');
  });
  await test('crop, image size, canvas size, undo refits', async () => {
    await key('c'); await drag([200, 200], [120, 150]); await key('Enter');
    let d = await doc(); ok(d.w === 120 && d.h === 150, `crop ${d.w}x${d.h}`);
    await key('v'); await key('Control+z'); ok((await doc()).w === 200, 'undo crop');
    await opt({ cropRatio: '1:1' }); await key('c'); await key('Enter');
    await menu('Image', 'Image Size…'); await page.locator('#sw').fill('100'); await page.getByRole('button', { name: 'OK' }).click();
    d = await doc(); ok(d.w === 100 && d.h === 100, `image size ${d.w}x${d.h}`); eq(await px(50, 50), W, 'content');
    await menu('Image', 'Canvas Size…'); await page.locator('#sw').fill('300'); await page.getByRole('button', { name: 'OK' }).click();
    ok((await doc()).w === 300, 'canvas size'); ok((await px(5, 50))[3] === 0, 'new area'); eq(await px(150, 50), W, 'centred');
  });
  await test('every adjustment (destructive) previews, applies, cancels', async () => {
    await colors('#804020', '#000000'); await key('Alt+Backspace');
    const apply = async (label, set = {}) => {
      await menu('Image', label);
      for (const [k, v] of Object.entries(set)) await page.getByLabel(`${k} value`).fill(String(v));
      await page.getByRole('button', { name: 'OK' }).click(); await page.waitForFunction(() => !ps.store.getState().busy && !ps.store.getState().dialog);
      await frame(); const p = await px(9, 9); await key('Control+z'); return p;
    };
    eq(await apply('Invert…'), [127, 191, 223, 255], 'invert');
    eq(await apply('Grayscale…'), [79, 79, 79, 255], 'gray');
    eq(await apply('Threshold…', { Level: 50 }), W, 'threshold');
    ok((await apply('Sepia…'))[0] > 90, 'sepia');
    eq(await apply('Brightness/Contrast…', { Brightness: 50 }), [178, 114, 82, 255], 'bright');
    ok((await apply('Exposure…', { 'Exposure (x0.01 stop)': 100 }))[0] >= 254, 'exposure');
    eq(await apply('Hue/Saturation…', { Hue: 120 }), [32, 128, 64, 255], 'hue', 4);
    ok((await apply('Color Balance…', { 'Yellow – Blue': 100 }))[2] > 60, 'balance');
    ok((await apply('Vibrance…', { Saturation: -100 }))[0] < 100, 'vibrance');
    eq(await px(9, 9), [128, 64, 32, 255], 'all undone');
    await menu('Image', 'Invert…'); await page.waitForTimeout(250); await page.getByRole('button', { name: 'Cancel' }).click(); eq(await px(9, 9), [128, 64, 32, 255], 'cancel');
    await menu('Image', 'Invert…'); await page.waitForTimeout(250); await page.keyboard.press('Escape'); eq(await px(9, 9), [128, 64, 32, 255], 'escape');
  });
  await test('blur and sharpen in worker', async () => {
    await key('m'); await drag([0, 0], [100, 200]); await key('Alt+Backspace'); await key('Control+d');
    await menu('Filter', 'Gaussian Blur…'); await page.getByRole('button', { name: 'OK' }).click();
    await page.waitForFunction(() => !ps.store.getState().busy && !ps.store.getState().dialog); await frame();
    const p = await px(100, 100); ok(p[1] > 60 && p[1] < 200, 'blurred edge ' + p); eq(await px(0, 100), R, 'edge kept'); ok((await px(0, 0))[3] === 255, 'opaque corners');
    await menu('Filter', 'Sharpen…'); await page.getByRole('button', { name: 'OK' }).click();
    await page.waitForFunction(() => !ps.store.getState().busy && !ps.store.getState().dialog);
  });
  await test('filter limited to selection', async () => {
    await key('m'); await drag([50, 50], [100, 100]); await menu('Filter', 'Invert…'); await page.getByRole('button', { name: 'OK' }).click();
    await page.waitForFunction(() => !ps.store.getState().busy && !ps.store.getState().dialog); await frame();
    eq(await px(70, 70), K, 'inside'); eq(await px(20, 20), W, 'outside');
  });
  await test('adjustment layer is non-destructive', async () => {
    await page.getByLabel('Add adjustment layer').selectOption('invert'); eq(await px(9, 9), K, 'inverted');
    await page.getByLabel('Opacity % value').fill('50'); await page.getByLabel('Opacity % value').press('Enter'); eq(await px(9, 9), [128, 128, 128, 255], 'half');
    await page.getByLabel('Hide layer').first().click(); eq(await px(9, 9), W, 'hidden');
    await page.getByLabel('Show layer').click();
    await page.getByLabel('Opacity % value').fill('100'); await page.getByLabel('Opacity % value').press('Enter');
    await st(() => document.activeElement.blur());
    await key('b'); await hard(); await colors('#000000', '#ffffff'); await drag([20, 100], [180, 100]);
    eq(await px(100, 100), W, 'masked area'); eq(await px(100, 30), K, 'still adjusted');
    await page.getByLabel('Add brightness adjustment layer').click();
    await page.getByRole('slider', { name: 'Properties' }).count();
    await page.locator('aside input[type=number][aria-label=" value"]').first().fill('100'); await page.keyboard.press('Enter');
    eq(await px(100, 30), [100, 100, 100, 255], 'brightness slider');
  });
  await test('clone stamp', async () => {
    await key('m'); await drag([20, 20], [60, 60]); await key('Alt+Backspace'); await key('Control+d');
    await key('s'); await hard(); await page.keyboard.down('Alt'); await click(40, 40); await page.keyboard.up('Alt');
    await click(150, 150); eq(await px(150, 150), R, 'cloned'); eq(await px(150, 180), W, 'only dab');
  });
  await test('export PNG/JPG/WEBP and save/load project', async () => {
    await key('u'); await drag([20, 20], [80, 80]); await key('t'); await click(20, 150); await page.getByLabel('Layer text').fill('Save me'); await key('Control+Enter');
    await page.getByLabel('Add adjustment layer').selectOption('hueSaturation'); await page.getByLabel('Add layer mask').click();
    const download = async (go) => { const [d] = await Promise.all([page.waitForEvent('download'), go()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
    for (const [f, ext, magic] of [['png', 'png', 'PNG'], ['jpeg', 'jpg', 'JFIF'], ['webp', 'webp', 'WEBP']]) {
      await menu('File', /Export/); await page.locator('#f').selectOption(f);
      const r = await download(() => page.getByRole('button', { name: 'Export', exact: true }).click());
      ok(r.name.endsWith(ext) && r.data.subarray(0, 16).toString('latin1').includes(magic), f);
    }
    const before = await st(() => ps.engine.composite().toDataURL());
    const saved = await download(() => key('Control+s'));
    fs.writeFileSync('/tmp/project.json', saved.data);
    await fresh();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), menu('File', /Load Project/)]);
    await chooser.setFiles('/tmp/project.json'); await page.waitForFunction(() => ps.store.getState().doc.layers.length === 4);
    ok(await st(() => ps.engine.composite().toDataURL()) === before, 'identical after reload');
  });
  await test('open image, place embedded, bad file', async () => {
    const png = Buffer.from((await st(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#0f0'; g.fillRect(0, 0, 400, 100); return c.toDataURL(); })).split(',')[1], 'base64');
    let [chooser] = await Promise.all([page.waitForEvent('filechooser'), menu('File', /Place Embedded/)]);
    await chooser.setFiles({ name: 'g.png', mimeType: 'image/png', buffer: png }); await page.waitForFunction(() => ps.engine.session); await key('Enter');
    eq(await px(100, 100), [0, 255, 0, 255], 'placed'); eq(await px(100, 20), W, 'fitted');
    [chooser] = await Promise.all([page.waitForEvent('filechooser'), key('Control+o')]);
    await chooser.setFiles({ name: 'g.png', mimeType: 'image/png', buffer: png }); await page.waitForFunction(() => ps.store.getState().doc.width === 400);
    [chooser] = await Promise.all([page.waitForEvent('filechooser'), key('Control+o')]);
    await chooser.setFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('nope') });
    await page.getByRole('status').filter({ hasText: 'not an image' }).waitFor({ timeout: 3000 });
  });
  await test('view: zoom, pan, grid, rulers, about credit', async () => {
    const view = () => st(() => ({ ...ps.engine.view }));
    await key('Control+0'); await key('Control+='); ok((await view()).scale > 1, 'zoom in');
    const a = await view(); await page.keyboard.down('Space'); await drag([50, 50], [80, 80]); await page.keyboard.up('Space'); ok((await view()).x !== a.x, 'pan');
    ok((await doc()).idx === 0, 'pan did not paint');
    await key('Control+r'); await key("Control+'");
    await menu('Help', /About/); ok(await page.getByRole('dialog').getByText('Developed by CA Randal Rodrigues').isVisible(), 'credit'); await key('Escape');
  });
  await test('colour picker and invalid size', async () => {
    await page.getByTitle('Foreground colour').click(); await page.getByLabel('Hex').fill('#336699'); await page.getByRole('button', { name: 'OK' }).click();
    ok(await st(() => ps.store.getState().fg) === '#336699', 'hex');
    await menu('File', /New Canvas/); await page.locator('#w').fill('16000'); await page.locator('#h').fill('16000'); await page.getByRole('button', { name: 'Create' }).click();
    ok((await doc()).w === 200, 'oversize rejected');
  });
  await test('random stress: tools, undo, redo', async () => {
    let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
    const keys = ['b', 'e', 'm', 'l', 'w', 'c', 'i', 'g', 's', 't', 'u', 'v', 'h', 'z', 'Control+z', 'Control+z', 'Control+Shift+z', 'Control+j', 'Control+e', 'Control+t', 'Enter', 'Escape', 'Delete', 'Control+d', 'Control+a', 'Control+Shift+N', 'Control+0', 'ArrowLeft'];
    for (let i = 0; i < 250; i++) {
      await st(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
      await key(keys[rnd(keys.length)]);
      if (rnd(2)) await drag([rnd(200), rnd(200)], [rnd(200), rnd(200)], [], 3);
      if (rnd(12) === 0 && await page.getByLabel('Layer text').count()) await page.getByLabel('Layer text').fill('abc');
    }
    await st(() => { ps.engine.endSession(false); });
    const same = await st(() => { const s = ps.store.getState(), a = ps.engine.composite().toDataURL(); ps.engine.markDirty(); return a === ps.engine.composite().toDataURL() && !!s.doc; });
    ok(same, 'composite cache is stale');
  });

  await test('typing negative and multi-digit numbers', async () => {
    await page.getByLabel('Add adjustment layer').selectOption('brightnessContrast');
    const box = page.locator('aside input[type=number][aria-label=" value"]').first();
    await box.fill(''); await box.pressSequentially('-50'); await box.press('Enter'); ok(await st(() => ps.store.getState().doc.layers[1].adjust.values.brightness) === -50, 'negative');
    await page.getByLabel('Add adjustment layer').selectOption('exposure');
    const gamma = page.locator('aside input[type=number][aria-label=" value"]').nth(2);
    await gamma.fill(''); await gamma.pressSequentially('150'); await gamma.press('Enter'); ok(await st(() => ps.store.getState().doc.layers[2].adjust.values.gamma) === 150, 'gamma');
  });
  await test('crop is never applied by accident, undo works with crop tool open', async () => {
    await key('b'); await hard(); await drag([20, 100], [180, 100]);
    await key('c'); await key('Control+z'); eq(await px(100, 100), W, 'undo ignored by idle crop');
    await key('v'); await key('c'); await drag([200, 200], [100, 100]); await key('b'); ok((await doc()).w === 200, 'tool change applied crop');
    await key('c'); await drag([200, 200], [100, 100]); await page.getByLabel('New layer', { exact: true }).click(); ok((await doc()).w === 200, 'panel click applied crop');
    await key('v'); await key('c'); await drag([200, 200], [100, 100]); await page.mouse.dblclick(...await at(50, 50)); ok((await doc()).w === 100, 'double-click applies');
  });
  await test('selected pixels survive a trip off canvas', async () => {
    await key('m'); await drag([50, 50], [100, 100]); await key('Alt+Backspace'); await key('v'); await drag([75, 75], [5, 75]);
    await key('Control+d'); await drag([150, 150], [190, 150]); await drag([100, 150], [130, 150]); eq(await px(55, 75), R, 'off-canvas pixels kept');
  });
  await test('text colour, size and alignment', async () => {
    await key('t'); await click(100, 100); await page.getByLabel('Layer text').fill('XXXX');
    await page.getByLabel('Text colour').fill('#00ff00'); await page.getByLabel('Alignment').selectOption('center');
    const size = page.getByLabel('Font size'); await size.fill(''); await size.pressSequentially('80'); await size.press('Enter');
    await page.getByRole('button', { name: 'Done' }).click();
    const t = await st(() => ps.store.getState().doc.layers[1].text); ok(t.color === '#00ff00' && t.align === 'center' && t.size === 80, JSON.stringify(t));
  });
  await test('large canvas brush stays responsive', async () => {
    await fresh(4000, 3000); await st(() => ps.engine.fit()); await key('b'); await opt({ size: 150 });
    const t = Date.now(); await drag([200, 200], [3800, 2800], [], 30); await frame(); ok(Date.now() - t < 8000, `slow: ${Date.now() - t}ms`);
  });
  await test('save through the system Save As window', async () => {
    await st(() => { window.written = null; window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write: async (b) => { window.written = b.size; }, close: async () => {} }) }); });
    await key('Control+s'); await page.waitForFunction(() => window.written > 100);
    await st(() => { window.showSaveFilePicker = async () => { throw new DOMException('x', 'AbortError'); }; });
    await key('Control+Shift+S'); await page.getByRole('button', { name: 'Export', exact: true }).click(); await frame();
  });

  await page.screenshot({ path: '/tmp/shot-end.png' });
  await fresh(800, 560); await st(() => ps.engine.fit()); await key('u'); await colors('#2d8ceb', '#1e1e1e'); await drag([60, 60], [360, 300]);
  await opt({ shape: 'ellipse' }); await colors('#f5a623', '#000000'); await drag([260, 180], [560, 460]);
  await key('t'); await colors('#222222', '#ffffff'); await opt({ fontSize: 56, bold: true }); await click(330, 500); await page.getByLabel('Layer text').fill('PhotoStudio'); await key('Control+Enter');
  await key('m'); await drag([520, 60], [720, 220]); await key('v'); await page.screenshot({ path: '/tmp/shot-ui.png' });
  console.log(`${passed} passed, ${failed.length} failed`); failed.forEach((f) => console.log('FAIL', f));
  await browser.close(); server.close();
})();
