/* BGS Dimension Selector runtime — BGS Overlay Hub.
   Loaded by the hub right before every other overlay script, together with window.BGS_DIMENSIONS
   (this visualizer's saved dimension stack, injected by src/hub.js).

   Rules (keeps every existing overlay looking exactly as before unless a stack was saved for it):
   - Stack never customised (updatedAt null, e.g. the factory ["2D"]) -> nothing changes.
   - Stack customised, or previewed with ?dims=2D,3D,... (Dimension Selector live preview):
       * <html> gets data-bgs-dimensions="2D 3D ..." and classes bgs-dim-on-2d ... bgs-dim-on-16d /
         bgs-dim-off-2d ... for CSS.
       * 4D / 5D / 6D: on the dimension-engine overlays, a layer missing from the stack acts like
         ?d4=0 / ?d5=0 / ?d6=0. An explicit ?d4=/?d5=/?d6= in the URL always wins.
       * 3D missing on a three.js depth overlay: the WebGL stage is hidden (flat 2D composition).
       * 2.5D missing on a depth overlay: perspective / parallax tilt on the stage is flattened.
   - ?dims=legacy ignores the saved stack.  ?diminfo=1 shows a small stack label (off by default, never in OBS).
   - Polls its own stack every 3 s and reloads when it changes, so saving in the selector updates OBS sources.
   Exposes window.BGSDimensions = { visualizer, enabled, customized, preview, has(d), reducedMotion }. */
(function () {
  'use strict';
  var ALL = ['2D', '2.5D', '3D', '4D', '5D', '6D', '7D', '8D', '9D', '10D', '11D', '12D', '13D', '14D', '15D', '16D'];
  var DEPTH_3D = ['fiber', 'ember', 'cube', 'cloud', 'hologram', 'shadow', 'city', 'orbit', 'led', 'metal', 'aurora', 'shards', 'flow'];
  var cfg = window.BGS_DIMENSIONS || null;
  var P = new URLSearchParams(location.search);
  var m = location.pathname.match(/\/overlay\/([a-z0-9-]+)/);
  var id = (cfg && cfg.visualizer) || (m && m[1]) || '';
  var root = document.documentElement;
  var cls = function (d) { return d.toLowerCase().replace('.', '-'); };
  var norm = function (s) { return String(s).trim().toUpperCase(); };

  var preview = null;
  if (P.has('dims') && norm(P.get('dims')) !== 'LEGACY') {
    preview = P.get('dims').split(',').map(norm).filter(function (d) { return ALL.indexOf(d) >= 0; });
  }
  var enabled = preview || (cfg && Array.isArray(cfg.enabledDimensions) ? cfg.enabledDimensions.slice() : ALL.slice());
  var active = !!preview || !!(cfg && cfg.customized);
  var has = function (d) { return !active || enabled.indexOf(d) >= 0; };
  var reduced = false;
  try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || P.get('motion') === 'reduced'; } catch (e) {}

  window.BGSDimensions = { visualizer: id, enabled: enabled, customized: !!(cfg && cfg.customized), preview: !!preview, active: active, has: has, reducedMotion: reduced, all: ALL };

  // 4D/5D/6D -> dimension engine flags (?d4=0 etc.). Only fill flags the URL does not set itself.
  if (active) {
    var origHas = URLSearchParams.prototype.has, origGet = URLSearchParams.prototype.get;
    var flagFor = { d4: '4D', d5: '5D', d6: '6D' };
    var isEngineFlag = function (sp, k) { return flagFor[k] && !origHas.call(P, k) && !origHas.call(sp, k) && enabled.indexOf(flagFor[k]) < 0; };
    URLSearchParams.prototype.has = function (k) { return isEngineFlag(this, k) ? true : origHas.call(this, k); };
    URLSearchParams.prototype.get = function (k) { return isEngineFlag(this, k) ? '0' : origGet.call(this, k); };
  }

  function mark() {
    if (!active) { root.setAttribute('data-bgs-dimensions', 'legacy'); return; }
    root.setAttribute('data-bgs-dimensions', enabled.join(' '));
    ALL.forEach(function (d) { root.classList.toggle('bgs-dim-on-' + cls(d), enabled.indexOf(d) >= 0); root.classList.toggle('bgs-dim-off-' + cls(d), enabled.indexOf(d) < 0); });
    if (reduced) root.classList.add('bgs-dim-reduced');
  }
  function css() {
    if (!active || document.getElementById('bgs-dimension-style')) return;
    var s = document.createElement('style'); s.id = 'bgs-dimension-style';
    var depth = DEPTH_3D.indexOf(id) >= 0;
    s.textContent =
      (depth ? 'html.bgs-dim-off-3d canvas.fx{visibility:hidden!important}' +
               'html.bgs-dim-off-3d .scene,html.bgs-dim-off-3d .cf{perspective:none!important}' : '') +
      '#bgs-dim-info{position:fixed;left:6px;top:6px;z-index:9999;font:600 11px/1.3 Inter,sans-serif;color:#bffaff;background:rgba(0,10,20,.7);border:1px solid rgba(0,229,255,.5);border-radius:6px;padding:4px 7px;pointer-events:none}';
    (document.head || root).appendChild(s);
  }
  function info() {
    if (P.get('diminfo') !== '1' || !document.body) return;
    var el = document.createElement('div'); el.id = 'bgs-dim-info';
    el.textContent = id + ': ' + (active ? enabled.join(' · ') : 'legacy (not customised)');
    document.body.appendChild(el);
  }
  mark(); css();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { css(); info(); }); else info();

  // Live updates: reload the OBS browser source when this visualizer's saved stack changes.
  if (!preview && P.get('dims') !== 'legacy' && id && window.fetch) {
    var key = function (c) { return JSON.stringify([c.enabledDimensions, c.updatedAt]); };
    var initial = cfg ? key(cfg) : null;
    setInterval(function () {
      fetch('/api/dimensions/visualizers/' + id, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
        if (!c) return;
        if (initial === null) { initial = key(c); return; }
        if (key(c) !== initial) location.reload();
      }).catch(function () {});
    }, 3000);
  }
})();
