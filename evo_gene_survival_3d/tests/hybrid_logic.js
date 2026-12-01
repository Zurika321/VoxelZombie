// Run with: node tests/hybrid_logic.js
const assert = require("node:assert/strict");
const path = require("node:path");

const storage = new Map();
global.window = global;
global.localStorage = {
  getItem: (key) => storage.get(key) || null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};

for (const file of ["balance_config.js", "evolution_genes.js", "hybrid_system.js"]) {
  require(path.join(__dirname, "..", "js", file));
}

const evo = new EvolutionGeneManager();
evo.resetToFreshLineage("TEST-SEED-1");
const missions = new HybridMissions(evo);

assert.equal(missions.board.length, 3);
assert.equal(evo.speciesId, "proto");
assert.equal(evo.getPlayerGroupBlockVariants().Weapon, "Không Vũ Khí");
assert.equal(evo.getPlayerGroupBlockVariants().Tail, "Không Đuôi");
assert.equal(Object.keys(window.HYBRID_PARTS).length, 15);
assert.equal(Object.keys(window.MUTATION_CATALOG).length, 12);

// 1. Hoàn thành nhiệm vụ CHỈ mở Mẫu Phôi (unlockedParts), KHÔNG tự cấy bộ phận, KHÔNG mở skill hay cho nâng gen sớm!
missions.board[0] = {
  kind: "kill",
  target: "armored_beetle",
  name: "Săn bọ cứng",
  rarity: "thường",
  progress: 1,
  targetCount: 2,
  part: "beetle_shell",
  gp: 4,
  expiresAt: Date.now() + 300000,
  done: false,
};
missions.advance("kill", "armored_beetle");

assert.ok(evo.unlockedParts.includes("beetle_shell"), "Phải nhận được Mẫu Phôi beetle_shell");
assert.equal(evo.equippedParts.Body, null, "Không được tự gắn bộ phận trước khi Sinh Sản");
assert.deepEqual(evo.graftedParts, [], "Chưa sinh sản thì chưa có bộ phận nào được cấy");
assert.deepEqual(evo.getAvailableSkillIds(), [], "Chưa cấy qua Sinh Sản thì chưa mở khóa kỹ năng nào");
assert.deepEqual(evo.equippedSkills, [null, null, null], "Không được tự gán skill vào ô chiến đấu");
assert.equal(evo.equipSkill(0, "armor_dash"), false, "Cấm gán skill khi bộ phận mới chỉ là Mẫu Phôi");
assert.equal(evo.upgradeGene("hard_shell"), false, "Cấm nâng cấp nhánh gen nguồn khi chưa từng cấy bộ phận đó lúc Sinh Sản");

const pending = new EvolutionGeneManager();
assert.ok(pending.loadFromStorage());
assert.ok(pending.unlockedParts.includes("beetle_shell"));
assert.equal(pending.equippedParts.Body, null);

// Không cho phép cấy bộ phận chưa có Mẫu Phôi
assert.equal(evo.breedHybrid("scorpion_head"), null);
assert.equal(evo.reproductionCount, 0);

// 2. Sinh sản tại Tổ Nhà và chọn cấy Mẫu Phôi -> Bộ phận gắn lên người, nhưng vẫn KHÔNG tự gán skill vào ô!
evo.currentLifeEP = 240;
const oldSeed = evo.currentSeed;
const result = evo.breedHybrid("beetle_shell");
assert.ok(result);
assert.equal(result.archived, false);
assert.equal(evo.equippedParts.Body, "beetle_shell");
assert.ok(evo.graftedParts.includes("beetle_shell"));
assert.deepEqual(evo.equippedSkills, [null, null, null], "Sau khi cấy qua Sinh Sản vẫn phải để người chơi tự chọn skill trong Hồ sơ");

// Bây giờ người chơi mới chủ động gán skill & nâng nhánh gen nguồn thành công!
assert.ok(evo.getAvailableSkillIds().includes("armor_dash"));
assert.ok(evo.equipSkill(0, "armor_dash"));
assert.ok(evo.equipSkill(1, "armor_stomp"));
assert.equal(evo.upgradeGene("hard_shell"), true, "Đã cấy beetle_shell khi Sinh Sản nên nâng được hard_shell");
assert.equal(evo.getMutationLevel("hard_shell"), 1);
assert.equal(evo.getTotalEP(), 0);
assert.equal(evo.reproductionCount, 1);
assert.notEqual(evo.currentSeed, oldSeed);
assert.ok(evo.getGrowthMetrics().reproductionBonusPct > 0);

// Kiểm tra PowerScore vẫn giữ > Bậc khởi đầu ngay cả khi EP đời mới vừa về 0!
const postBreedPower = evo.getPowerAssessment();
assert.ok(postBreedPower.powerScore > 20, "PowerScore phải phản ánh số lần sinh sản, bộ phận đã cấy, skill và đột biến");
assert.ok(postBreedPower.hpMult > 1.3 && postBreedPower.atkMult > 1.2, "Quái phải mạnh theo Player ngay cả khi EP = 0 sau Sinh Sản");

// 3. Chết mất 20% EP nhưng giữ Đột Biến & Bộ Phận Đã Cấy
evo.currentLifeEP = 100;
const death = evo.triggerDeathTransition("DEATH-SEED");
assert.equal(death.epLost, 20);
assert.equal(evo.getTotalEP(), 80);
assert.equal(evo.getMutationLevel("hard_shell"), 1);
assert.equal(evo.equippedParts.Body, "beetle_shell");

// 4. Lưu tối đa 3 Giống Lai Thủ Lĩnh & mở khóa các loài Phi Sinh Vật Nguyên Tố (Ếch Lửa, Golem Băng, Tinh Linh Lôi Quang)
evo.unlockPart("magma_frog_head");
evo.currentLifeEP = 220;
evo.breedHybrid("magma_frog_head");
assert.equal(evo.savedSpecies.length, 1);
assert.equal(evo.savedSpecies[0].variants.Body, "Thân Giáp Gai");
assert.equal(evo.equippedParts.Head, "magma_frog_head");
assert.ok(evo.getAvailableSkillIds().includes("fire_breath"), "Cấy Đầu Ếch Dung Nham khi Sinh Sản mở chiêu Phun Hỏa Ngục");
assert.ok(evo.equipSkill(2, "fire_breath"));

evo.unlockPart("frost_core_body");
evo.currentLifeEP = 220;
evo.breedHybrid("frost_core_body");
// Đổi Body từ beetle_shell sang frost_core_body sẽ gỡ armor_dash/armor_stomp nhưng giữ fire_breath của Head!
assert.deepEqual(evo.equippedSkills, [null, null, "fire_breath"]);
assert.equal(evo.equipSkill(0, "armor_stomp"), false);
assert.ok(evo.equipSkill(0, "ice_aegis"));
assert.ok(evo.equipSkill(1, "glacier_slam"));

evo.unlockPart("storm_wings");
evo.unlockPart("tesla_coil_tail");
evo.currentLifeEP = 220;
evo.breedHybrid("storm_wings");
evo.currentLifeEP = 220;
evo.breedHybrid("tesla_coil_tail");
assert.ok(evo.equipSkill(0, "thunder_tempest"));
assert.ok(evo.equipSkill(1, "chain_lightning"));

assert.equal(evo.savedSpecies.length, 3, "Giữ tối đa 3 Giống Lai Thủ Lĩnh gần nhất");
assert.ok(evo.savedSpecies.every((s) => s.skills.length >= 2));

evo.currentLifeEP = 450;
const apexPower = evo.getPowerAssessment();
assert.ok(apexPower.threatTier >= 4, "Khi trang bị đủ bộ phận nguyên tố và sinh sản nhiều lần phải đạt Bậc Nguy Hiểm >= 4");
assert.deepEqual(
  apexPower.unlockedElementals,
  ["magma_frog", "frost_golem", "storm_construct"],
  "Phải thức tỉnh đầy đủ Ếch Dung Nham, Golem Băng Tinh và Thực Thể Lôi Quang"
);

const restored = new EvolutionGeneManager();
assert.equal(restored.loadFromStorage(), true);
assert.equal(restored.savedSpecies.length, 3);
assert.equal(restored.equippedParts.Tail, "tesla_coil_tail");
assert.equal(restored.equippedSkills[0], "thunder_tempest");
assert.equal(restored.reproductionCount, 5);

console.log("Hybrid V3 strict breeding graft, elemental awakening, PowerScore scaling, save/load: PASS");
