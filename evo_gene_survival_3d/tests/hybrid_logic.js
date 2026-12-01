// Run with: node tests/hybrid_logic.js
const assert = require('node:assert/strict');
const path = require('node:path');
const storage = new Map();
global.window = global;
global.localStorage = {
  getItem: key => storage.get(key) || null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
for (const file of ['balance_config.js', 'evolution_genes.js', 'hybrid_system.js']) {
  require(path.join(__dirname, '..', 'js', file));
}

const evo = new EvolutionGeneManager();
evo.resetToFreshLineage('TEST-SEED-1');
const missions = new HybridMissions(evo);
assert.equal(missions.board.length, 3);
assert.equal(evo.speciesId, 'proto');
assert.equal(evo.getPlayerGroupBlockVariants().Weapon, 'Không Vũ Khí');

missions.board[0] = { kind: 'kill', target: 'armored_beetle', name: 'Săn bọ cứng', progress: 1, targetCount: 2, part: 'beetle_shell', gp: 2, expiresAt: Date.now() + 300000, done: false };
missions.advance('kill', 'armored_beetle');
assert.ok(evo.unlockedParts.includes('beetle_shell'));
assert.deepEqual(evo.equippedSkills.slice(0, 2), ['armor_dash', 'armor_stomp']);
assert.equal(evo.genePoints, 2);
assert.equal(evo.upgradeGene('hard_shell'), true);
assert.equal(evo.getPassiveBonuses().physDamageReductionPct, 12);

evo.currentLifeEP = 240;
const oldSeed = evo.currentSeed;
const result = evo.breedHybrid();
assert.equal(result.archived, true);
assert.equal(evo.getTotalEP(), 0);
assert.equal(evo.reproductionCount, 1);
assert.notEqual(evo.currentSeed, oldSeed);
assert.equal(evo.savedSpecies.length, 1);
assert.equal(evo.getMutationLevel('hard_shell'), 1);
assert.ok(evo.getGrowthMetrics().reproductionBonusPct > 0);

evo.currentLifeEP = 100;
const death = evo.triggerDeathTransition('DEATH-SEED');
assert.equal(death.epLost, 20);
assert.equal(evo.getTotalEP(), 80);
assert.equal(evo.getMutationLevel('hard_shell'), 1);
assert.equal(evo.savedSpecies.length, 1);

evo.unlockPart('scorpion_body');
evo.equipSkill(0, 'venom_sweep');
evo.currentLifeEP = 220; evo.breedHybrid();
evo.unlockPart('sky_wings');
evo.equipSkill(0, 'hybrid_flight');
evo.currentLifeEP = 220; evo.breedHybrid();
evo.unlockPart('scorpion_head');
evo.equipSkill(0, 'venom_spit');
evo.currentLifeEP = 220; evo.breedHybrid();
assert.equal(evo.savedSpecies.length, 3);
assert.ok(evo.savedSpecies.every(s => s.skills.length >= 2));

const restored = new EvolutionGeneManager();
assert.equal(restored.loadFromStorage(), true);
assert.equal(restored.savedSpecies.length, 3);
assert.equal(restored.equippedSkills[0], 'venom_spit');
assert.equal(restored.reproductionCount, 4);
assert.equal(restored.getTotalEP(), 0);
console.log('Hybrid lineage, mission rewards, death, breeding, save/load: PASS');
