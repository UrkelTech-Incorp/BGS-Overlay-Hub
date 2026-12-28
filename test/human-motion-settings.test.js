const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'public/lib/human-motion-settings.js'), 'utf8');

function load(search = '', pathname = '/overlay/suit') {
  const window = { location: { search, pathname }, document: { documentElement: { dataset: {} } } };
  vm.runInNewContext(source, { window, URLSearchParams });
  return window;
}

test('human motion settings default safely and publish overlay-local dataset', () => {
  const w = load('', '/overlay/hologram');
  assert.deepEqual({ ...w.BGSHumanMotion }, {
    appearance: 'photo-holo', dance: 'auto', stage: 'transparent', overlay: 'hologram'
  });
  assert.equal(w.document.documentElement.dataset.bgsAppearance, 'photo-holo');
  assert.equal(w.document.documentElement.dataset.bgsStage, 'transparent');
});

test('valid appearance, dance and stage query values are read independently', () => {
  const w = load('?appearance=stylized&dance=salsa2&stage=hybrid', '/overlay/duo');
  assert.equal(w.BGSHumanMotion.appearance, 'stylized');
  assert.equal(w.BGSHumanMotion.dance, 'salsa2');
  assert.equal(w.BGSHumanMotion.stage, 'hybrid');
  assert.equal(w.BGSHumanMotion.overlay, 'duo');
});

test('invalid appearance and stage values fall back safely', () => {
  const w = load('?appearance=alien&dance=not-a-clip&stage=opaque');
  assert.equal(w.BGSHumanMotion.appearance, 'photo-holo');
  assert.equal(w.BGSHumanMotion.dance, 'not-a-clip');
  assert.equal(w.BGSHumanMotion.stage, 'transparent');
});

test('all four flagship overlays load the shared settings helper', () => {
  for (const name of ['suit', 'duo', 'hologram', 'shadow']) {
    const html = fs.readFileSync(path.join(ROOT, 'public/overlays', name + '.html'), 'utf8');
    assert.match(html, /\/lib\/human-motion-settings\.js/);
  }
});
