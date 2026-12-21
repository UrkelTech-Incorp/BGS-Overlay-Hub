/* BGS Overlay Hub - custom font list + font selection runtime.
   Generated from the font files in /fonts/bgs-custom/. Exposes window.BGS_FONTS.
   Selection: URL ?font=<id|family> wins, else the saved overlay default (settings page), else the overlay's own built-in fonts. */
(function(){'use strict';
var FONTS=[{"id": "a-charming-font", "family": "A Charming Font", "file": "/fonts/bgs-custom/a-charming-font.ttf", "custom": true}, {"id": "alex-murphy-solid", "family": "Alex Murphy Solid", "file": "/fonts/bgs-custom/alex-murphy-solid.ttf", "custom": true}, {"id": "astro-867", "family": "Astro 867", "file": "/fonts/bgs-custom/astro-867.ttf", "custom": true}, {"id": "astro-868", "family": "Astro 868", "file": "/fonts/bgs-custom/astro-868.ttf", "custom": true}, {"id": "astro-869", "family": "Astro 869", "file": "/fonts/bgs-custom/astro-869.ttf", "custom": true}, {"id": "beast", "family": "BEAST", "file": "/fonts/bgs-custom/beast.otf", "custom": true}, {"id": "blood-crow", "family": "Blood Crow", "file": "/fonts/bgs-custom/blood-crow.ttf", "custom": true}, {"id": "casper", "family": "Casper", "file": "/fonts/bgs-custom/casper.ttf", "custom": true}, {"id": "crown-title", "family": "Crown Title", "file": "/fonts/bgs-custom/crown-title.ttf", "custom": true}, {"id": "depleted-uranium", "family": "DEPLETED URANIUM", "file": "/fonts/bgs-custom/depleted-uranium.ttf", "custom": true}, {"id": "empire", "family": "Empire", "file": "/fonts/bgs-custom/empire.ttf", "custom": true}, {"id": "estave", "family": "Estave", "file": "/fonts/bgs-custom/estave.ttf", "custom": true}, {"id": "fette-classic-unz-fraktur", "family": "Fette classic UNZ Fraktur", "file": "/fonts/bgs-custom/fette-classic-unz-fraktur.ttf", "custom": true}, {"id": "fonstars", "family": "Fonstars", "file": "/fonts/bgs-custom/fonstars.otf", "custom": true}, {"id": "ghostbusters", "family": "Ghostbusters", "file": "/fonts/bgs-custom/ghostbusters.ttf", "custom": true}, {"id": "icebox-art-condensed-italic", "family": "Icebox Art Condensed Italic", "file": "/fonts/bgs-custom/icebox-art-condensed-italic.ttf", "custom": true}, {"id": "icebox-art-condensed", "family": "Icebox Art Condensed", "file": "/fonts/bgs-custom/icebox-art-condensed.ttf", "custom": true}, {"id": "icebox-art-italic", "family": "Icebox Art Italic", "file": "/fonts/bgs-custom/icebox-art-italic.ttf", "custom": true}, {"id": "icebox-art-staggered-italic", "family": "Icebox Art Staggered Italic", "file": "/fonts/bgs-custom/icebox-art-staggered-italic.ttf", "custom": true}, {"id": "icebox-art-staggered", "family": "Icebox Art Staggered", "file": "/fonts/bgs-custom/icebox-art-staggered.ttf", "custom": true}, {"id": "icebox-art", "family": "Icebox Art", "file": "/fonts/bgs-custom/icebox-art.ttf", "custom": true}, {"id": "kingdom-hearts", "family": "Kingdom Hearts", "file": "/fonts/bgs-custom/kingdom-hearts.ttf", "custom": true}, {"id": "luckiest-guy", "family": "Luckiest Guy", "file": "/fonts/bgs-custom/luckiest-guy.ttf", "custom": true}, {"id": "mardox", "family": "Mardox", "file": "/fonts/bgs-custom/mardox.ttf", "custom": true}, {"id": "marvel", "family": "Marvel", "file": "/fonts/bgs-custom/marvel.ttf", "custom": true}, {"id": "nasalization", "family": "Nasalization", "file": "/fonts/bgs-custom/nasalization.ttf", "custom": true}, {"id": "pokemon-solid", "family": "Pokemon Solid", "file": "/fonts/bgs-custom/pokemon-solid.ttf", "custom": true}, {"id": "polar-snow", "family": "Polar Snow", "file": "/fonts/bgs-custom/polar-snow.ttf", "custom": true}, {"id": "potra-light", "family": "Potra", "file": "/fonts/bgs-custom/potra-light.ttf", "custom": true}, {"id": "powerpuff", "family": "Powerpuff", "file": "/fonts/bgs-custom/powerpuff.otf", "custom": true}, {"id": "powtex", "family": "Powtex", "file": "/fonts/bgs-custom/powtex.ttf", "custom": true}, {"id": "prince", "family": "Prince", "file": "/fonts/bgs-custom/prince.ttf", "custom": true}, {"id": "punched", "family": "Punched", "file": "/fonts/bgs-custom/punched.ttf", "custom": true}, {"id": "snowkybrush", "family": "snowkybrush", "file": "/fonts/bgs-custom/snowkybrush.ttf", "custom": true}, {"id": "vampire", "family": "Vampire", "file": "/fonts/bgs-custom/vampire.ttf", "custom": true}, {"id": "venom", "family": "VENOM", "file": "/fonts/bgs-custom/venom.ttf", "custom": true}, {"id": "wrestlemania", "family": "WRESTLEMANIA", "file": "/fonts/bgs-custom/wrestlemania.ttf", "custom": true}];
var BUILTIN=[{"id": "inter", "family": "Inter", "custom": false}, {"id": "orbitron", "family": "Orbitron", "custom": false}, {"id": "rajdhani", "family": "Rajdhani", "custom": false}, {"id": "michroma", "family": "Michroma", "custom": false}, {"id": "bebas-neue", "family": "Bebas Neue", "custom": false}, {"id": "jetbrains-mono", "family": "JetBrains Mono", "custom": false}];
window.BGS_FONTS={custom:FONTS,builtin:BUILTIN,all:BUILTIN.concat(FONTS)};
function norm(s){return String(s||'').toLowerCase().replace(/[\s_-]+/g,'');}
function find(v){ if(v===undefined||v===null) return null; var k=norm(v); if(!k||k==='default'||k==='auto') return null;
  var all=window.BGS_FONTS.all; for(var i=0;i<all.length;i++){ if(norm(all[i].id)===k||norm(all[i].family)===k) return all[i]; } return null; }
window.BGS_FONTS.find=find;
var P=new URLSearchParams(location.search);
var styleEl=null, current=null;
function q(f){ return "'"+f.family.replace(/'/g,"\\'")+"'"; }
function css(f){
  var fam=q(f);
  return ':root{--bgs-font:'+fam+'}'+
   '#title,#artist,.title,.artist,#title *,#artist *,.title *,.artist *,.ttl,.ttl *,#run,#run *,#trk,#trk *{font-family:'+fam+',Inter,sans-serif !important}';
}
function reraster(){ if(typeof window.BGS_FONT_RERASTER==='function') try{ window.BGS_FONT_RERASTER(); }catch(e){} }
function apply(){
  var B=window.BGS||{};
  var v=P.has('font')?P.get('font'):(B.defaults&&B.defaults.font);
  var f=find(v);
  var key=f?f.family:'';
  if(key===current) return;
  current=key;
  if(!f){ if(styleEl){styleEl.remove(); styleEl=null;} document.documentElement.removeAttribute('data-bgs-font'); B.font=null; reraster(); return; }
  if(!styleEl){ styleEl=document.createElement('style'); styleEl.id='bgs-font-override'; document.head.appendChild(styleEl); }
  styleEl.textContent=css(f);
  document.documentElement.setAttribute('data-bgs-font',f.id);
  B.font=f;
  var done=function(){ reraster(); window.dispatchEvent(new Event('resize')); if(B.layout) try{B.layout();}catch(e){} };
  if(document.fonts&&document.fonts.load){ document.fonts.load('16px '+q(f)).then(done,done); } else done();
}
window.BGS_FONTS.apply=apply;
function hook(){
  var B=window.BGS; if(!B) return;
  B.on('state',apply);
  apply();
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',hook); else hook();
})();
