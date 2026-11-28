const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const memory = new Map();
const localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key), key: i => [...memory.keys()][i] ?? null, get length() { return memory.size; } };
const context = { console, localStorage };
for (const file of ['assets/textures.js', 'shared/core.js']) vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
const c = context.VZCore;
const reg = c.getEffectiveRegistry();
function chunk(seed, x, z, save) { return c.generateChunkData(seed, x, z, reg, save); }
function snapshot(value) { return JSON.stringify([...value.blocks]); }

assert.equal(Object.keys(c.DEFAULT_REGIONS).length, 6, 'Sáu Zone mặc định');
assert.equal(memory.size, 0, 'Nội dung mặc định không ghi vào bản lưu');
const a = chunk('stable', -1, 0), b = chunk('stable', 3, 3), a2 = chunk('stable', -1, 0);
assert.equal(snapshot(a), snapshot(a2), 'Độc lập thứ tự tải');
assert.notEqual(snapshot(a), snapshot(chunk('other', -1, 0)), 'Seed khác đổi map');
assert.ok(b.blocks.size > 0);

const zoneSamples = Array.from({ length: 21 }, (_, i) => c.getZoneAtBlock('stable', i * 8 - 80, 8, reg));
assert.ok(zoneSamples.some((zone, i) => i && zone.id === zoneSamples[i - 1].id), 'Zone kéo dài qua nhiều ô 8×8');
const sizes = new Set(zoneSamples.map(zone => zone.size.toFixed(3)));
assert.ok(sizes.size > 1, 'Kích thước Zone thay đổi theo seed/vị trí');
assert.ok(zoneSamples.some(zone => zone.region.id !== 'reg_shelter'), 'Các Zone khác khu khởi đầu có mặt');
for (let x = -64; x <= 64; x += 3) {
  for (const id of ['reg_shelter', 'reg_swamp', 'reg_snow']) {
    const form = c.getLandformAtBlock('stable', x, 12, reg.regions[id]);
    assert.ok(reg.regions[id].allowedLandforms.includes(form), `${id} chỉ sinh địa mạo cho phép`);
  }
}

for (let n = 0; n < 6; n++) for (let x = -24; x <= 24; x += 8) for (let z = -24; z <= 24; z += 4) {
  const seed = `world-${n}`;
  const left = c.computeSeamlessSurfaceHeightAt(seed, x - 1, z, null, 32, reg);
  const right = c.computeSeamlessSurfaceHeightAt(seed, x, z, null, 32, reg);
  const above = c.computeSeamlessSurfaceHeightAt(seed, x, z - 1, null, 32, reg);
  assert.ok(Math.abs(left - right) <= 3, `Không có vách 8×8 tại ${seed}:${x},${z}`);
  assert.ok(Math.abs(above - right) <= 3, `Không có vách 8×8 hướng Z tại ${seed}:${x},${z}`);
}
assert.ok(Math.abs(c.smoothNoise2D('stable', -.000001, 4, 40, 'edge') - c.smoothNoise2D('stable', 0, 4, 40, 'edge')) < .001, 'Noise liên tục qua số 0');

const world = c.createNewWorldSave({ seed: 'harvest' });
const generated = chunk(world.seed, 0, 0, world);
const entry = [...generated.blocks].find(([, cell]) => cell.blockId === 'blk_pebble' && cell.naturalResource);
assert.ok(entry, 'Có đá cuội bắt đầu');
const [key] = entry;
const [wx, wy, wz] = key.split(',').map(Number);
const gained = c.recordBlockHarvest(world, generated.blocks, wx, wy, wz, reg);
assert.ok(gained.success && gained.xpResult.xpGained > 0, 'Khai thác tài nguyên nhận XP');
assert.equal(world.playerMods[key], null);
assert.equal(chunk(world.seed, 0, 0, world).blocks.has(key), false, 'Tải lại không tái sinh tài nguyên đã khai thác');
const newKey = '7,20,7';
const placement = c.recordBlockPlacement(world, generated.blocks, 7, 20, 7, 'blk_plank');
assert.ok(placement.success);
assert.equal(chunk(world.seed, 0, 0, world).blocks.get(newKey).blockId, 'blk_plank', 'Khối đặt được khôi phục');
assert.ok(Object.keys(world.harvestedResources).length === 0, 'Không lưu lặp tọa độ đã khai thác');
assert.ok(!JSON.stringify(world).includes('reg_wild_forest'), 'Bản lưu không chép Zone mặc định');
assert.equal(c.canHarvestBlockWithTool(reg.blocks.blk_stone, reg.items.itm_starter_axe).allowed, false, 'Đá cần cúp');
assert.equal(c.canHarvestBlockWithTool(reg.blocks.blk_stone, reg.items.itm_stone_pickaxe).allowed, true);
assert.equal(c.canHarvestBlockWithTool(reg.blocks.blk_bedrock).allowed, false);
assert.equal(c.getMapDimensionsForLevel(3).width, 7);
assert.equal(c.getMapDimensionsForLevel(3).height, 5);
assert.ok(c.getZombieNightWaveStats(50).maxZombies <= reg.spawnRules.hardCapMaxZombies);
console.log('PASS: seed, Zone, mép ô, địa mạo, bản lưu delta, đào/đặt khối, cấp và đêm zombie');
