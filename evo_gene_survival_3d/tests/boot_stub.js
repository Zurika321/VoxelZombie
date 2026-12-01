// Smoke test of startup wiring without a browser engine; not a visual/mobile test.
const assert = require('node:assert/strict');
const path = require('node:path');
const store = new Map();
global.window = global;
global.innerWidth = 1200;
global.innerHeight = 720;
global.localStorage = {
  getItem: k => store.get(k) || null,
  setItem: (k,v) => store.set(k,v),
  removeItem: k => store.delete(k),
};
global.Image = class { set src(value) { this._src = value; } };
global.requestAnimationFrame = () => {};
const elements = new Map();
function element() {
  const listeners = new Map();
  const e = {
    style: {}, dataset: {}, children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener(type, fn) { listeners.set(type, fn); },
    querySelector() { return element(); },
    querySelectorAll() { return []; },
    replaceChildren(...children) { this.children = children; },
    appendChild(child) { this.children.push(child); },
    removeChild(child) { this.children.splice(this.children.indexOf(child), 1); },
    get firstChild() { return this.children[0]; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
    getContext() { return {}; },
  };
  return e;
}
global.document = {
  getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
  createElement() { return element(); },
  addEventListener() {}, querySelectorAll() { return []; },
};
global.addEventListener = (type, fn) => { if (type === 'DOMContentLoaded') fn(); };
for (const file of ['balance_config.js','combat_shapes.js','creature_data.js','species_venom.js','species_armor.js','animator_runtime.js','world_3d.js','evolution_genes.js','hybrid_system.js','app.js']) {
  require(path.join(__dirname,'..','js',file));
}
assert.ok(global.EVO_GAME);
assert.equal(global.EVO_GAME.missions.board.length,3);
assert.equal(global.EVO_GAME.creatures.filter(c => c.isBoss).length,4);
assert.equal(global.EVO_GAME.world.nests.filter(n => n.isHome).length,1);
assert.equal(global.EVO_GAME.creatures.every(c => c.variants.Weapon === 'Không Vũ Khí'),true);
const weapon = global.EVO_GAME.animator.model.groupBlocks.find(g => g.name === 'Weapon');
for (const blockId of weapon.variants.flatMap(v => v.blockIds)) {
  assert.equal(global.EVO_GAME.animator.groupBlockAllows(blockId, global.EVO_GAME.evo.getPlayerGroupBlockVariants(), 'proto'), false);
}
global.EVO_GAME.setMenu('charModal');
global.EVO_GAME.renderModalContent();
const game = global.EVO_GAME;
game.evo.unlockPart('beetle_shell');
game.evo.currentLifeEP = 230;
game.evo.breedHybrid();
game.world.initWithSeed(game.evo.currentSeed);
game.initPlayerState();
game.spawnAIFauna();
assert.equal(game.world.nests.filter(n => n.id.startsWith('saved_nest_')).length, 1);
assert.equal(game.creatures.filter(c => c.isBoss).length, 5);
assert.equal(game.creatures.some(c => c.isBoss && c.name.includes('Dòng lai đời')), true);
console.log('Boot, HUD, mission panel, bosses, weapon-hidden rigs: PASS');
