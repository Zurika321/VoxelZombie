// Run with: node tests/boot_stub.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const store = new Map();
global.window = global;
global.innerWidth = 1280;
global.innerHeight = 720;
global.localStorage = {
  getItem: (k) => store.get(k) || null,
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
};
global.Image = class {
  set src(value) {
    this._src = value;
  }
};
global.requestAnimationFrame = () => {};

const elements = new Map();
function element() {
  const listeners = new Map();
  return {
    style: {},
    dataset: {},
    children: [],
    value: "",
    textContent: "",
    innerHTML: "",
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() {
        return false;
      },
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    querySelector() {
      return element();
    },
    querySelectorAll() {
      return [];
    },
    replaceChildren(...children) {
      this.children = children;
    },
    appendChild(child) {
      this.children.push(child);
    },
    removeChild(child) {
      this.children.splice(this.children.indexOf(child), 1);
    },
    get firstChild() {
      return this.children[0];
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 100, height: 100 };
    },
    getContext() {
      return {};
    },
  };
}

global.document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  },
  createElement() {
    return element();
  },
  addEventListener() {},
  querySelectorAll() {
    return [];
  },
};
global.addEventListener = (type, fn) => {
  if (type === "DOMContentLoaded") fn();
};

for (const file of [
  "balance_config.js",
  "combat_shapes.js",
  "creature_data.js",
  "species_venom.js",
  "species_armor.js",
  "animator_runtime.js",
  "world_3d.js",
  "evolution_genes.js",
  "hybrid_system.js",
  "app.js",
]) {
  require(path.join(__dirname, "..", "js", file));
}

const game = global.EVO_GAME;
const limits = global.BALANCE_CONFIG.FAUNA;

assert.ok(game, "EVO_GAME phải khởi tạo thành công");
assert.equal(game.missions.board.length, 3, "Bảng nhiệm vụ phải có đúng 3 nhiệm vụ");
assert.equal(game.world.nests.filter((n) => n.isHome).length, 1, "Phải có đúng 1 Tổ Nhà");

// 1. Kiểm tra kiểm soát spawn, ẩn Weapon cầm tay & dây xích lãnh thổ Tổ
assert.ok(game.creatures.length <= limits.populationCap, "Tổng sinh vật không vượt populationCap (24)");
assert.ok(
  game.creatures.filter((c) => c.isRoamer).length <= limits.roamingTarget,
  "Quái lang thang không vượt roamingTarget (9)"
);
assert.equal(
  game.creatures.every((c) => c.variants.Weapon === "Không Vũ Khí"),
  true,
  "Toàn bộ sinh vật phải ẩn Weapon cầm tay"
);
const homeNest = game.world.nests.find((n) => n.isHome);
assert.equal(
  game.creatures
    .filter((c) => c.isRoamer)
    .every((c) => Math.hypot(c.x - homeNest.x, c.z - homeNest.z) >= limits.homeSafeRadius),
  true,
  "Quái lang thang không được spawn trong vùng an toàn 24m của Tổ Nhà"
);
assert.equal(
  game.creatures
    .filter((c) => c.isBoss || c.isNestGuard)
    .every((c) => c.homeAnchor && Number.isFinite(c.homeAnchor.x) && Number.isFinite(c.homeAnchor.z)),
  true,
  "Mọi Thủ Lĩnh và Cư Dân canh tổ phải có neo lãnh thổ homeAnchor"
);

// 2. Kiểm tra Boss mạnh hơn rõ rệt và có bộ kỹ năng đa chiêu
const wildBosses = game.creatures.filter((c) => c.isBoss && !c.isKin);
assert.equal(wildBosses.length, 3, "Khởi đầu Tier 1 có 3 Boss tổ hoang dã (+1 Boss đồng tộc giữ Tổ Nhà)");
for (const boss of wildBosses) {
  assert.ok(Array.isArray(boss.bossSkillPool) && boss.bossSkillPool.length >= 3, `Boss ${boss.name} phải có >= 3 kỹ năng`);
  assert.ok(boss.maxHp >= 400 && boss.atk >= 25, `Chỉ số Boss ${boss.name} phải đủ uy lực`);
}

// Kiểm tra GroupBlock Weapon & Tail ẩn mặc định trên Player mới
const weaponGroup = game.animator.model.groupBlocks.find((g) => g.name === "Weapon");
for (const blockId of weaponGroup.variants.flatMap((v) => v.blockIds)) {
  assert.equal(game.animator.groupBlockAllows(blockId, game.evo.getPlayerGroupBlockVariants(), "proto"), false);
}
const tailGroup = game.animator.model.groupBlocks.find((g) => g.name === "Tail");
for (const blockId of tailGroup.variants.flatMap((v) => v.blockIds)) {
  assert.equal(game.animator.groupBlockAllows(blockId, game.evo.getPlayerGroupBlockVariants(), "proto"), false);
}

game.setMenu("charModal");
game.renderModalContent();
game.activeModalTab = "genes";
game.renderModalContent();

// 3. Kiểm tra thức tỉnh Tổ Phi Sinh Vật Nguyên Tố & Scaling Quái khi Player mạnh lên
const initialRoamer = game.creatures.find((c) => c.isRoamer);
initialRoamer.hp = initialRoamer.maxHp * 0.5;
const baseRoamerStats = { hp: initialRoamer.maxHp, atk: initialRoamer.atk };

game.evo.unlockPart("magma_frog_head");
game.evo.currentLifeEP = 220;
game.evo.breedHybrid("magma_frog_head");
game.evo.equipSkill(0, "fire_breath");
game.evo.equipSkill(1, "magma_glob");

game.evo.unlockPart("frost_core_body");
game.evo.currentLifeEP = 220;
game.evo.breedHybrid("frost_core_body");
game.evo.equipSkill(2, "ice_aegis");

game.evo.unlockPart("storm_wings");
game.evo.currentLifeEP = 220;
game.evo.breedHybrid("storm_wings");
game.evo.currentLifeEP = 420;

// Gọi updateAIEcosystem để kích hoạt scaling và thức tỉnh Tổ Nguyên Tố
game.updateAIEcosystem(0.016, game.evo.getGrowthMetrics());

assert.ok(
  initialRoamer.maxHp > baseRoamerStats.hp * 1.4 && initialRoamer.atk > baseRoamerStats.atk * 1.3,
  "Quái phải tự động mạnh lên đáng kể khi Player tăng PowerScore"
);
assert.ok(Math.abs(initialRoamer.hp / initialRoamer.maxHp - 0.5) < 0.02, "Giữ nguyên tỷ lệ máu hiện tại khi scale");

const elemNests = game.world.nests.filter((n) => n.isElementalNest);
assert.equal(elemNests.length, 3, "Khi đạt Bậc Nguy Hiểm >= 4 phải trồi lên đủ 3 Tổ Nguyên Tố (Ếch Lửa, Golem Băng, Lôi Quang)");
assert.ok(game.creatures.some((c) => c.speciesId === "magma_frog" && c.isBoss), "Phải có Boss Ếch Lửa Dung Nham");
assert.ok(game.creatures.some((c) => c.speciesId === "frost_golem" && c.isBoss), "Phải có Boss Golem Băng Tinh");
assert.ok(game.creatures.some((c) => c.speciesId === "storm_construct" && c.isBoss), "Phải có Boss Thực Thể Lôi Quang");
assert.ok(game.creatures.length <= limits.populationCap, "Kể cả khi mở thêm Tổ Nguyên Tố vẫn không bao giờ vượt trần populationCap");

// 4. Kiểm tra bổ sung quái lang thang theo nhịp không bao giờ tràn trần
game.creatures = game.creatures.filter((c) => !c.isRoamer);
for (let i = 0; i < 30; i++) {
  game.simTime += limits.respawnInterval;
  game.updateAIEcosystem(0.016, game.evo.getGrowthMetrics());
  assert.ok(game.creatures.length <= limits.populationCap);
  assert.ok(game.creatures.filter((c) => c.isRoamer).length <= limits.roamingTarget);
}

// 5. Kiểm tra toàn diện chuẩn JSON Bone_Animator_Studio.html (v23) cho tất cả gói JSON và hàm export
const studioFiles = [
  "evo_creature_studio_project.json",
  "species_armor_project.json",
  "species_venom_project.json",
];
const dirs = ["down", "up", "left", "right"];
const spritesDir = path.join(__dirname, "..", "assets", "sprites");

function assertValidStudioV23Package(pkg, label) {
  assert.equal(pkg.format, "BoneAnimatorStudioWeb", `${label}: sai format`);
  assert.equal(pkg.version, 2, `${label}: sai version`);
  assert.ok(pkg.model && pkg.assets, `${label}: thiếu model hoặc assets`);

  for (const d of dirs) {
    assert.ok(Array.isArray(pkg.model.bones[d]) && pkg.model.bones[d].length >= 10, `${label}: thiếu bones hướng ${d}`);
    assert.ok(Array.isArray(pkg.model.blocks[d]) && pkg.model.blocks[d].length >= 20, `${label}: thiếu blocks hướng ${d}`);
    for (const blk of pkg.model.blocks[d]) {
      assert.ok(blk.z >= 126 && blk.z <= 176, `${label}: ZWorld ${blk.z} ngoài chuẩn 126..176`);
      assert.ok(pkg.assets[blk.img]?.startsWith("data:image/png;base64,"), `${label}: thiếu base64 asset ${blk.img}`);
      assert.ok(fs.existsSync(path.join(spritesDir, blk.img)), `${label}: thiếu file PNG ${blk.img} trên đĩa`);
    }
  }

  // GroupBlocks phải loại trừ lẫn nhau hoàn toàn (không trùng blockId giữa 2 variant/group)
  const seenBlockIds = new Set();
  for (const grp of pkg.model.groupBlocks) {
    for (const v of grp.variants) {
      for (const bid of v.blockIds) {
        assert.equal(seenBlockIds.has(bid), false, `${label}: trùng blockId ${bid} trong GroupBlocks`);
        seenBlockIds.add(bid);
      }
    }
  }

  // Mọi keyframe xương bắt buộc có đủ { x, y, a, l, ease } và l > 0 để không co xương trên Bone_Animator_Studio.html
  for (const [animName, anim] of Object.entries(pkg.model.animationSets)) {
    for (const d of dirs) {
      const dirKeys = anim.keys[d];
      assert.ok(dirKeys, `${label}: animation ${animName} thiếu hướng ${d}`);
      for (const [boneId, frames] of Object.entries(dirKeys)) {
        for (const [fIdx, kf] of Object.entries(frames)) {
          for (const prop of ["x", "y", "a", "l"]) {
            assert.equal(
              typeof kf[prop] === "number" && Number.isFinite(kf[prop]),
              true,
              `${label}: ${animName}.${d}.${boneId}[${fIdx}] thiếu ${prop}`
            );
          }
          assert.ok(kf.l > 0, `${label}: ${animName}.${d}.${boneId}[${fIdx}] có chiều dài xương l <= 0`);
          assert.equal(typeof kf.ease, "string", `${label}: thiếu ease`);
        }
      }
    }
  }
}

for (const f of studioFiles) {
  const fullPath = path.join(__dirname, "..", "assets", f);
  const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  assertValidStudioV23Package(parsed, f);
}

const exportedPkg = game.animator.exportStudioPackage(game.evo.getPlayerGroupBlockVariants(), "proto");
assertValidStudioV23Package(exportedPkg, "exportStudioPackage(proto)");

console.log("World boot, controlled spawn caps, Boss multi-skill kits, live scaling & Studio v23 JSON schema: PASS");
