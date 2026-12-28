/* BGS Human Motion Division: validated per-overlay URL configuration.
 * Query parameters are scoped to this browser-source URL, so OBS sources are isolated.
 * Supported: appearance=photo-holo|stylized, dance=auto|<clip>, stage=transparent|3d|hybrid.
 */
(function (root) {
  'use strict';
  const params = new URLSearchParams(root.location.search);
  const allowed = {
    appearance: ['photo-holo', 'stylized'],
    stage: ['transparent', '3d', 'hybrid']
  };
  const read = (key, fallback) => {
    const value = params.get(key);
    return value && value.length <= 48 ? value : fallback;
  };
  const appearance = read('appearance', 'photo-holo');
  const stage = read('stage', 'transparent');
  root.BGSHumanMotion = Object.freeze({
    appearance: allowed.appearance.includes(appearance) ? appearance : 'photo-holo',
    dance: read('dance', 'auto'),
    stage: allowed.stage.includes(stage) ? stage : 'transparent',
    // Exposed for future control-room UI; each overlay reads only its own URL.
    overlay: (root.location.pathname.split('/').pop() || '').toLowerCase()
  });
  root.document.documentElement.dataset.bgsAppearance = root.BGSHumanMotion.appearance;
  root.document.documentElement.dataset.bgsStage = root.BGSHumanMotion.stage;
})(window);
