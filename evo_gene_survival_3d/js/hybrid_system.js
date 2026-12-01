/**
 * Hệ Thống Dòng Lai Gen, Cấy Ghép Khi Sinh Sản, Uy Áp Tiến Hoá & Bảng Nhiệm Vụ (js/hybrid_system.js)
 * - QUY TẮC BẮT BUỘC:
 *   1. Hoàn thành nhiệm vụ CHỈ nhận Điểm Gen + Mẫu Phôi Bộ Phận (`unlockedParts` — bản vẽ sinh học chờ cấy).
 *   2. TUYỆT ĐỐI KHÔNG tự mở bộ phận trên người, KHÔNG mở khóa kỹ năng ngay, KHÔNG tự động add skill vào ô hành động!
 *   3. Chỉ khi đủ điều kiện và thực hiện SINH SẢN tại Tổ Nhà, người chơi chọn 1 Mẫu Phôi để CẤY cho đời tiếp theo (`equippedParts` & `graftedParts`).
 *   4. Sau khi cấy qua Sinh Sản, kỹ năng của các bộ phận đang cấy trên cơ thể mới mở trong Hồ sơ `[C]` để người chơi chủ động gắn vào 3 ô kỹ năng, và nhánh gen bị động tương ứng mới cho phép nâng cấp!
 */
(function () {
  const B = window.BALANCE_CONFIG;

  const parts = {
    // --- HEAD (ĐẦU) ---
    scorpion_head: {
      id: "scorpion_head",
      name: "Đầu Nọc Bọ Cạp",
      source: "venom_stalker",
      geneType: "gene_poison",
      group: "Head",
      variant: "Đầu Nanh Độc",
      skills: ["venom_spit"],
      basicEffect: "poison",
      basicEffectName: "Vuốt Nhiễm Độc (+1 tầng độc)",
      isElemental: false,
      minThreatTier: 1,
      icon: "☣️",
      statBonus: { hp: 8, atk: 3, speed: 0.2 },
    },
    beetle_horn: {
      id: "beetle_horn",
      name: "Sừng Đá Thiết Giáp",
      source: "horn_predator",
      geneType: "gene_predator",
      group: "Head",
      variant: "Đầu Sừng Thiết Giáp",
      skills: ["armor_throw", "horn_gore"],
      basicEffect: "horn_knock",
      basicEffectName: "Húc Sừng Chấn Động (+12% sát thương, đẩy lùi)",
      isElemental: false,
      minThreatTier: 1,
      icon: "🦏",
      statBonus: { hp: 18, atk: 4, speed: 0 },
    },
    magma_frog_head: {
      id: "magma_frog_head",
      name: "Đầu Ếch Dung Nham",
      source: "magma_frog",
      geneType: "gene_magma",
      group: "Head",
      variant: "Đầu Ếch Dung Nham",
      skills: ["fire_breath", "magma_glob"],
      basicEffect: "burn",
      basicEffectName: "Hàm Lửa Nhiệt Nham (+1 tầng Thiêu Đốt)",
      isElemental: true,
      minThreatTier: 2,
      icon: "🐸",
      statBonus: { hp: 24, atk: 6, speed: 0.1 },
    },
    frost_golem_head: {
      id: "frost_golem_head",
      name: "Đầu Golem Băng Tinh",
      source: "frost_golem",
      geneType: "gene_frost",
      group: "Head",
      variant: "Đầu Golem Băng Tinh",
      skills: ["frost_shards", "glacial_beam"],
      basicEffect: "frost",
      basicEffectName: "Nanh Băng Vĩnh Cửu (+1 tầng Hàn Băng)",
      isElemental: true,
      minThreatTier: 3,
      icon: "🧊",
      statBonus: { hp: 32, atk: 5, speed: 0 },
    },

    // --- BODY (THÂN) ---
    grazer_glands: {
      id: "grazer_glands",
      name: "Tuyến Mầm Hồi Phục",
      source: "herb_grazer",
      geneType: "gene_biolum",
      group: "Body",
      variant: "Thân Mầm Quang Hợp",
      skills: ["hybrid_recover", "hybrid_sprint"],
      isElemental: false,
      minThreatTier: 1,
      icon: "🌿",
      statBonus: { hp: 22, atk: 1, speed: 0.35 },
    },
    beetle_shell: {
      id: "beetle_shell",
      name: "Mai Giáp Gai Cứng",
      source: "armored_beetle",
      geneType: "gene_carapace",
      group: "Body",
      variant: "Thân Giáp Gai",
      skills: ["armor_dash", "armor_stomp", "hybrid_roar"],
      isElemental: false,
      minThreatTier: 1,
      icon: "🛡️",
      statBonus: { hp: 42, atk: 3, speed: -0.15 },
    },
    scorpion_body: {
      id: "scorpion_body",
      name: "Thân Tuyến Độc Quang",
      source: "venom_stalker",
      geneType: "gene_poison",
      group: "Body",
      variant: "Thân Độc Quang",
      skills: ["venom_sweep", "venom_trap", "hybrid_spore_pulse"],
      isElemental: false,
      minThreatTier: 1,
      icon: "🦂",
      statBonus: { hp: 20, atk: 4, speed: 0.25 },
    },
    magma_core_body: {
      id: "magma_core_body",
      name: "Thân Lõi Nham Thạch",
      source: "magma_frog",
      geneType: "gene_magma",
      group: "Body",
      variant: "Thân Lõi Dung Nham",
      skills: ["lava_leap", "flame_nova"],
      isElemental: true,
      minThreatTier: 2,
      icon: "🌋",
      statBonus: { hp: 48, atk: 6, speed: 0.1 },
    },
    frost_core_body: {
      id: "frost_core_body",
      name: "Giáp Khối Băng Tinh",
      source: "frost_golem",
      geneType: "gene_frost",
      group: "Body",
      variant: "Thân Golem Băng Tinh",
      skills: ["ice_aegis", "glacier_slam"],
      isElemental: true,
      minThreatTier: 3,
      icon: "❄️",
      statBonus: { hp: 62, atk: 4, speed: -0.1 },
    },

    // --- WINGS (CÁNH) ---
    sky_wings: {
      id: "sky_wings",
      name: "Cánh Chuồn Quang Học",
      source: "skywing_hunter",
      geneType: "gene_flight",
      group: "Wings",
      variant: "Cánh Chuồn Quang Học",
      skills: ["hybrid_flight", "hybrid_dive"],
      isElemental: false,
      minThreatTier: 1,
      icon: "🦋",
      statBonus: { hp: 8, atk: 2, speed: 0.55 },
    },
    bat_wings: {
      id: "bat_wings",
      name: "Cánh Màng Dơi Cổ",
      source: "crystal_mite",
      geneType: "gene_flight",
      group: "Wings",
      variant: "Cánh Dơi Đột Biến",
      skills: ["hybrid_flight", "sonic_screech"],
      isElemental: false,
      minThreatTier: 1,
      icon: "🦇",
      statBonus: { hp: 14, atk: 3, speed: 0.40 },
    },
    storm_wings: {
      id: "storm_wings",
      name: "Cánh Từ Trường Lôi Quang",
      source: "storm_construct",
      geneType: "gene_storm",
      group: "Wings",
      variant: "Cánh Lôi Quang",
      skills: ["hybrid_flight", "storm_blink", "thunder_tempest"],
      isElemental: true,
      minThreatTier: 4,
      icon: "⚡",
      statBonus: { hp: 26, atk: 7, speed: 0.75 },
    },

    // --- TAIL / CORE (ĐUÔI & LÕI NGUYÊN TỐ) ---
    scorpion_stinger_tail: {
      id: "scorpion_stinger_tail",
      name: "Đuôi Chích Nọc Độc",
      source: "venom_stalker",
      geneType: "gene_poison",
      group: "Tail",
      variant: "Đuôi Nọc Bọ Cạp",
      skills: ["venom_lash", "venom_barrage"],
      isElemental: false,
      minThreatTier: 1,
      icon: "💉",
      statBonus: { hp: 12, atk: 4, speed: 0.15 },
    },
    flame_sac_tail: {
      id: "flame_sac_tail",
      name: "Túi Lửa Phun Trào",
      source: "magma_frog",
      geneType: "gene_magma",
      group: "Tail",
      variant: "Đuôi Lõi Nhiệt Nham",
      skills: ["fire_breath", "ember_mine"],
      isElemental: true,
      minThreatTier: 2,
      icon: "🔥",
      statBonus: { hp: 20, atk: 6, speed: 0.15 },
    },
    tesla_coil_tail: {
      id: "tesla_coil_tail",
      name: "Tụ Điện Lôi Quang",
      source: "storm_construct",
      geneType: "gene_storm",
      group: "Tail",
      variant: "Đuôi Tụ Điện Lôi Quang",
      skills: ["chain_lightning", "overcharge_pulse"],
      isElemental: true,
      minThreatTier: 4,
      icon: "🔋",
      statBonus: { hp: 24, atk: 7, speed: 0.35 },
    },
  };

  const PART_GROUPS = ["Head", "Body", "Wings", "Tail"];
  const GROUP_LABELS = {
    Head: "Đầu (Head)",
    Body: "Thân (Body)",
    Wings: "Cánh (Wings)",
    Tail: "Đuôi / Lõi (Tail)",
  };

  const baseVariants = {
    Head: "Đầu Mầm Sinh",
    Body: "Thân Mầm Sinh",
    Wings: "Không Cánh",
    Tail: "Không Đuôi",
    Weapon: "Không Vũ Khí",
  };

  // Đảm bảo toàn bộ AI_SPECIES_TEMPLATES dùng chung rig chuẩn và ẩn Weapon cầm tay
  for (const template of window.AI_SPECIES_TEMPLATES) {
    template.rigSpeciesId = "proto";
    template.variants = {
      ...baseVariants,
      ...(template.variants || {}),
      Weapon: "Không Vũ Khí",
    };
  }

  const manager = window.EvolutionGeneManager.prototype;

  const baseReset = manager.resetToFreshLineage;
  manager.resetToFreshLineage = function (seed) {
    baseReset.call(this, seed);
    this.speciesId = "proto";
    this.reproductionCount = 0;
    this.genePoints = 0;
    this.unlockedParts = []; // Kho Mẫu Phôi thu từ nhiệm vụ (CHƯA CẤY!)
    this.graftedParts = [];  // Lịch sử các bộ phận ĐÃ TỪNG CẤY qua Sinh Sản
    this.equippedParts = { Head: null, Body: null, Wings: null, Tail: null };
    this.equippedSkills = [null, null, null];
    this.basicEffect = "none";
    this.savedSpecies = [];
    this.missionState = null;
  };

  const originalSave = manager.saveToStorage;
  manager.saveToStorage = function () {
    if (!originalSave.call(this)) return false;
    try {
      const data = JSON.parse(localStorage.getItem(this.STORAGE_KEY));
      data.hybrid = {
        reproductionCount: this.reproductionCount,
        genePoints: this.genePoints,
        unlockedParts: this.unlockedParts,
        graftedParts: this.graftedParts,
        equippedParts: this.equippedParts,
        equippedSkills: this.equippedSkills,
        basicEffect: this.basicEffect,
        savedSpecies: this.savedSpecies.slice(0, 3),
        missionState: this.missionState,
      };
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      console.warn("Lưu cá thể lai thất bại:", e);
      return false;
    }
  };

  const originalLoad = manager.loadFromStorage;
  manager.loadFromStorage = function () {
    const ok = originalLoad.call(this);
    if (!ok) return false;
    let h = {};
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY) || localStorage.getItem(this.LEGACY_KEY_V2);
      h = (raw && JSON.parse(raw)?.hybrid) || {};
    } catch (_) {}

    this.speciesId = "proto";
    this.reproductionCount = Math.max(0, Math.floor(Number(h.reproductionCount) || 0));
    this.genePoints = Math.max(0, Math.floor(Number(h.genePoints) || 0));
    this.unlockedParts = Array.isArray(h.unlockedParts) ? [...new Set(h.unlockedParts.filter((id) => parts[id]))] : [];

    this.equippedParts = { Head: null, Body: null, Wings: null, Tail: null };
    // Ràng buộc chặt: chỉ có thể đang mang bộ phận nếu đã trải qua ít nhất 1 lần sinh sản!
    if (this.reproductionCount > 0 && h.equippedParts && typeof h.equippedParts === "object") {
      for (const group of PART_GROUPS) {
        const id = h.equippedParts[group];
        if (id && parts[id]?.group === group && this.unlockedParts.includes(id)) {
          this.equippedParts[group] = id;
        }
      }
    }

    const savedGrafted = Array.isArray(h.graftedParts) ? h.graftedParts.filter((id) => parts[id]) : [];
    const activeEquipped = Object.values(this.equippedParts).filter(Boolean);
    this.graftedParts = [...new Set([...savedGrafted, ...activeEquipped])];

    // Chỉ cho phép giữ các kỹ năng thuộc bộ phận ĐANG CẤY trên cơ thể
    const allowedSkills = this.getAvailableSkillIds();
    this.equippedSkills = Array.from({ length: 3 }, (_, i) => {
      const sk = h.equippedSkills?.[i] || null;
      return sk && allowedSkills.includes(sk) ? sk : null;
    });

    const headPart = this.equippedParts.Head ? parts[this.equippedParts.Head] : null;
    this.basicEffect = headPart && headPart.basicEffect === h.basicEffect ? h.basicEffect : "none";

    this.savedSpecies = Array.isArray(h.savedSpecies)
      ? h.savedSpecies
          .slice(0, 3)
          .filter((s) => s && typeof s === "object")
          .map((s) => ({
            ...s,
            name: String(s.name || "Cá thể lai").slice(0, 40),
            skills: Array.isArray(s.skills) ? s.skills.slice(0, 3).filter((id) => B.SKILLS[id]) : [],
            variants: { ...baseVariants, ...(s.variants || {}), Weapon: "Không Vũ Khí" },
          }))
      : [];
    this.missionState = h.missionState || null;
    return true;
  };

  manager.getCurrentSpecies = function () {
    return {
      ...window.SPECIES_CATALOG.proto,
      name: "Dòng lai tiến hoá",
      icon: "🧬",
      activeSkillIds: this.equippedSkills,
    };
  };

  /**
   * CHỈ trả về kỹ năng của các bộ phận ĐANG ĐƯỢC CẤY trên cơ thể (sau khi chọn trong lúc Sinh Sản).
   * Mẫu phôi mới mở từ nhiệm vụ (`unlockedParts` chưa cấy) KHÔNG mở kỹ năng!
   */
  manager.getAvailableSkillIds = function () {
    return [
      ...new Set(
        Object.values(this.equippedParts || {})
          .filter(Boolean)
          .flatMap((id) => parts[id]?.skills || [])
      ),
    ];
  };

  manager.getPlayerGroupBlockVariants = function () {
    const v = { ...baseVariants };
    for (const [g, id] of Object.entries(this.equippedParts || {})) {
      if (id && parts[id]?.group === g) {
        v[g] = parts[id].variant;
      }
    }
    return v;
  };

  /**
   * Khi hoàn thành nhiệm vụ: CHỈ thêm Mẫu Phôi vào kho chờ Sinh Sản (`unlockedParts`).
   * Tuyệt đối KHÔNG tự cấy vào `equippedParts` và KHÔNG tự thêm skill!
   */
  manager.unlockPart = function (id) {
    if (!parts[id] || this.unlockedParts.includes(id)) return false;
    this.unlockedParts.push(id);
    this.saveToStorage();
    return true;
  };

  manager.isPartEquipped = function (id) {
    return !!(id && parts[id] && this.equippedParts[parts[id].group] === id);
  };

  manager.hasGraftedGeneSource = function (geneKey) {
    const owned = new Set([...(this.graftedParts || []), ...Object.values(this.equippedParts || {}).filter(Boolean)]);
    for (const pid of owned) {
      const p = parts[pid];
      if (!p) continue;
      if (p.geneType === geneKey) return true;
      if (geneKey === "gene_carapace" && p.source === "armored_beetle") return true;
      if (geneKey === "gene_predator" && (p.source === "horn_predator" || p.id === "beetle_horn")) return true;
      if (geneKey === "gene_poison" && p.source === "venom_stalker") return true;
      if (geneKey === "gene_biolum" && p.source === "herb_grazer") return true;
    }
    return false;
  };

  manager.equipSkill = function (idx, skillId) {
    if (!Number.isInteger(idx) || idx < 0 || idx > 2) return false;
    if (skillId && !this.getAvailableSkillIds().includes(skillId)) return false;
    if (skillId) {
      this.equippedSkills = this.equippedSkills.map((s, i) => (i !== idx && s === skillId ? null : s));
    }
    this.equippedSkills[idx] = skillId || null;
    this.saveToStorage();
    return true;
  };

  /**
   * Nâng nhánh gen bị động: Bắt buộc đã CẤY ít nhất 1 bộ phận thuộc hệ gen đó qua Sinh Sản!
   */
  manager.upgradeGene = function (id) {
    const m = window.MUTATION_CATALOG[id];
    const level = this.getMutationLevel(id);
    const cost = 2 + level * 2;
    if (!m || level >= m.maxLevel || this.genePoints < cost) return false;
    if (!this.hasGraftedGeneSource(m.sourceGene)) return false;
    this.genePoints -= cost;
    this.inheritedMutations[id] = level + 1;
    this.saveToStorage();
    return true;
  };

  const originalEffective = manager.getEffectiveSkillParams;
  manager.getEffectiveSkillParams = function (id) {
    const sk = originalEffective.call(this, id);
    if (!sk) return null;
    if (id === "proto_basic") {
      const passives = this.getPassiveBonuses();
      if (this.basicEffect === "poison" && this.equippedParts.Head === "scorpion_head") {
        sk.name = "Vuốt Nhiễm Độc";
        sk.icon = "☣️";
        sk.addPoisonStacks = 1;
        sk.poisonDmgPerSec = Number((3.2 * passives.poisonDamageMultiplier).toFixed(2));
        sk.poisonDuration = 3.5;
        sk.poisonMaxStacks = 3;
        sk.desc = "Đòn đánh thường tẩm độc, găm 1 tầng Độc tố lên mục tiêu.";
      } else if (this.basicEffect === "horn_knock" && this.equippedParts.Head === "beetle_horn") {
        sk.name = "Sừng Chấn Động";
        sk.icon = "🦏";
        sk.atkMult = 1.15;
        sk.knockbackDist = 1.8;
        sk.desc = "Đòn húc sừng mạnh (+15% sát thương) và đẩy lùi 1.8m.";
      } else if (this.basicEffect === "burn" && this.equippedParts.Head === "magma_frog_head") {
        sk.name = "Hàm Lửa Nhiệt Nham";
        sk.icon = "🔥";
        sk.atkMult = 1.12;
        sk.addBurnStacks = 1;
        sk.burnDmgPerSec = Number((4.2 * passives.fireDamageMultiplier).toFixed(2));
        sk.burnDuration = 3.5;
        sk.desc = "Cắn táp kèm lửa dung nham, gây 1 tầng Thiêu Đốt.";
      } else if (this.basicEffect === "frost" && this.equippedParts.Head === "frost_golem_head") {
        sk.name = "Nanh Băng Vĩnh Cửu";
        sk.icon = "❄️";
        sk.atkMult = 1.10;
        sk.addFrostStacks = 1;
        sk.slowPct = 22;
        sk.slowDuration = 2.0;
        sk.desc = "Đòn đánh phủ sương lạnh (+1 tầng Hàn Băng; đủ 3 tầng gây Đóng Băng!).";
      }
    }
    return sk;
  };

  /**
   * Tính toán Cộng Chỉ Số từ Bộ Phận Đã Cấy + Thưởng Sinh Sản
   */
  const originalGrowth = manager.getGrowthMetrics;
  manager.getGrowthMetrics = function () {
    const m = originalGrowth.call(this);
    let partHp = 0;
    let partAtk = 0;
    let partSpd = 0;
    for (const id of Object.values(this.equippedParts || {})) {
      const sb = id && parts[id]?.statBonus;
      if (sb) {
        partHp += sb.hp || 0;
        partAtk += sb.atk || 0;
        partSpd += sb.speed || 0;
      }
    }
    const breedBonus = 1 + Math.min(B.REPRODUCTION.maxBreedStatBonus, (this.reproductionCount || 0) * B.REPRODUCTION.perBreedStatBonus);
    m.maxHp = Math.round((m.maxHp + partHp) * breedBonus);
    m.baseAtk = Math.round((m.baseAtk + partAtk) * breedBonus);
    m.baseSpeed = Number(Math.max(5.5, m.baseSpeed + partSpd).toFixed(2));
    m.reproductionBonusPct = Math.round((breedBonus - 1) * 100);
    return m;
  };

  /**
   * Đánh giá Sức Mạnh Tổng Thể (`PowerScore`) & Bậc Nguy Hiểm Sinh Thái (`ThreatTier`)
   * Dùng để tăng sức mạnh Quái tương xứng khi Player mạnh lên và mở khóa các Loài Phi Sinh Vật!
   */
  manager.getPowerAssessment = function () {
    const F = B.FAUNA;
    const m = this.getGrowthMetrics();
    const stageScore = Math.max(0, m.stage - 1) * F.powerPerStage;
    const breedScore = (this.reproductionCount || 0) * F.powerPerBreed;

    let partScore = 0;
    let equippedCount = 0;
    let elementalCount = 0;
    for (const id of Object.values(this.equippedParts || {})) {
      if (!id || !parts[id]) continue;
      equippedCount++;
      if (parts[id].isElemental) {
        elementalCount++;
        partScore += F.powerPerElementalPart;
      } else {
        partScore += F.powerPerBioPart;
      }
    }

    const activeSkillCount = (this.equippedSkills || []).filter(Boolean).length;
    const skillScore = activeSkillCount * F.powerPerEquippedSkill;

    const totalMutLevels = Object.values(this.inheritedMutations || {}).reduce((s, lv) => s + (Number(lv) || 0), 0);
    const mutScore = totalMutLevels * F.powerPerMutationLevel;

    const powerScore = Math.round(stageScore + breedScore + partScore + skillScore + mutScore);
    const threatTier = Math.max(1, 1 + Math.floor(powerScore / F.powerPerThreatTier));

    const hpMult = Number((1 + powerScore * F.enemyHpPerPower).toFixed(3));
    const atkMult = Number((1 + powerScore * F.enemyAtkPerPower).toFixed(3));
    const speedMult = Number((1 + Math.min(F.enemyMaxSpeedBonus, powerScore * F.enemySpeedPerPower)).toFixed(3));
    const epMult = Number((1 + powerScore * F.enemyEpRewardPerPower).toFixed(3));
    const scaleBonus = Math.min(0.28, (threatTier - 1) * F.enemyScalePerTier);

    const unlockedElementals = [];
    for (const [spId, reqTier] of Object.entries(F.elementalUnlockTiers || {})) {
      if (threatTier >= reqTier) unlockedElementals.push(spId);
    }

    return {
      powerScore,
      threatTier,
      equippedCount,
      elementalCount,
      activeSkillCount,
      totalMutLevels,
      hpMult,
      atkMult,
      speedMult,
      epMult,
      scaleBonus,
      unlockedElementals,
    };
  };

  const originalReproCheck = manager.evaluateReproductionState;
  manager.evaluateReproductionState = function (player, nests, time) {
    const own = (nests || []).filter((n) => n.isHome);
    const state = originalReproCheck.call(this, player, own, time);
    if (!own.length) state.missingText = "Không tìm thấy Tổ Nhà của dòng lai";
    return { ...state, canReproduce: state.canReproduce && own.length > 0 };
  };

  /**
   * Sinh sản dòng lai sang Thế hệ mới tại Tổ Nhà:
   * - Lưu giống lai bố mẹ nếu có >= 2 kỹ năng chủ động.
   * - Cấy đúng 1 bộ phận đã chọn (`implantId`) từ Kho Mẫu Phôi vào cơ thể đời con.
   * - TUYỆT ĐỐI KHÔNG tự động gán skill mới vào `equippedSkills`; người chơi chủ động gắn trong Hồ sơ!
   */
  manager.breedHybrid = function (implantId = null) {
    if (implantId !== null && (!parts[implantId] || !this.unlockedParts.includes(implantId))) {
      return null;
    }

    const currentEP = this.getTotalEP();
    const activeSkills = this.equippedSkills.filter(Boolean);
    let archived = false;

    // Lưu hình thái và toàn bộ bộ kỹ năng của đời bố mẹ nếu có >= 2 kỹ năng chủ động
    if (activeSkills.length >= 2) {
      const variants = this.getPlayerGroupBlockVariants();
      const signature = JSON.stringify({
        variants,
        skills: activeSkills.slice().sort(),
        basicEffect: this.basicEffect,
      });
      const species = {
        id: `hybrid_${this.generation}`,
        name: `Dòng lai đời ${this.generation}`,
        signature,
        variants,
        skills: activeSkills.slice(),
        basicEffect: this.basicEffect,
        bossLevel: Math.max(1, this.reproductionCount + 1),
      };
      this.savedSpecies = [species, ...this.savedSpecies.filter((s) => s.signature !== signature)].slice(0, 3);
      archived = true;
    }

    let implantedPartName = null;
    if (implantId !== null) {
      const targetGroup = parts[implantId].group;
      this.equippedParts[targetGroup] = implantId;
      if (!this.graftedParts.includes(implantId)) {
        this.graftedParts.push(implantId);
      }
      implantedPartName = parts[implantId].name;

      // Chỉ giữ lại các skill vẫn tương thích với bộ phận đang mang; KHÔNG tự động gán skill mới!
      const available = this.getAvailableSkillIds();
      this.equippedSkills = this.equippedSkills.map((id) => (id && available.includes(id) ? id : null));

      const headPart = this.equippedParts.Head ? parts[this.equippedParts.Head] : null;
      if (!headPart || headPart.basicEffect !== this.basicEffect) {
        this.basicEffect = "none";
      }
    }

    this.generationHistory.unshift({
      generation: this.generation,
      seed: this.currentSeed,
      outcome: archived ? "Sinh sản & Lưu giống lai" : "Sinh sản chuyển thế hệ",
      epBefore: currentEP,
      epInherited: 0,
      epLost: currentEP,
      chosenMutation: implantedPartName ? `Cấy [${implantedPartName}]` : "Duy trì cấu trúc cơ thể hiện tại",
      droppedMutations: [],
    });
    this.generationHistory = this.generationHistory.slice(0, 15);

    this.reproductionCount++;
    this.generation++;
    this.inheritedEP = 0;
    this.currentLifeEP = 0;
    for (const k of Object.keys(this.samples)) this.samples[k] = 0;
    this.antiFarmTracker = {};
    this.currentSeed = this.generateNewSeed(this.generation);
    this.missionState = null;
    this.lastRegressionLostEP = 0;
    this.lastTransitionType = "reproduce";

    const bonusPct = this.getGrowthMetrics().reproductionBonusPct;
    this.lastTransitionReason = `Sinh sản Thế hệ #${this.generation}: ${
      implantedPartName ? `Đã cấy bộ phận [${implantedPartName}] (vào Hồ sơ [C] để gắn kỹ năng mới!)` : "Giữ bộ phận bố mẹ"
    } • EP về 0 • +${bonusPct}% HP/ATK vĩnh viễn.`;

    this.saveToStorage();
    return {
      generation: this.generation,
      newSeed: this.currentSeed,
      archived,
      implantedPartId: implantId,
      implantedPartName,
      newBonus: bonusPct,
    };
  };

  const originalDeath = manager.triggerDeathTransition;
  manager.triggerDeathTransition = function (seed) {
    const result = originalDeath.call(this, seed);
    this.missionState = null;
    this.saveToStorage();
    return result;
  };

  /**
   * Hệ thống 3 Hợp Đồng Nhiệm Vụ Gen Xoay Vòng Mỗi 5 Phút
   * - Tự động mở thêm nhiệm vụ săn Phi Sinh Vật Nguyên Tố (Ếch Lửa, Golem Băng, Thực Thể Lôi Quang)
   *   khi Player đạt ngưỡng Bậc Nguy Hiểm tương ứng!
   */
  const MISSION_POOL = [
    // Nhiệm vụ Sinh Học (Bậc 1+)
    { kind: "kill", target: "armored_beetle", name: "Săn Giáp Thú Sừng Đá", targetCount: 2, part: "beetle_shell", rarity: "thường", gp: 2, minTier: 1 },
    { kind: "kill", target: "venom_stalker", name: "Săn Bọ Cạp Độc", targetCount: 2, part: "scorpion_head", rarity: "thường", gp: 2, minTier: 1 },
    { kind: "kill", target: "venom_stalker", name: "Thu Đuôi Chích Nọc", targetCount: 2, part: "scorpion_stinger_tail", rarity: "thường", gp: 3, minTier: 1 },
    { kind: "kill", target: "herb_grazer", name: "Săn Mầm Thảo Hiền Lành", targetCount: 3, part: "grazer_glands", rarity: "thường", gp: 2, minTier: 1 },
    { kind: "kill", target: "mire_spore", name: "Thu Tuyến Độc Đầm Lầy", targetCount: 2, part: "scorpion_body", rarity: "thường", gp: 2, minTier: 1 },
    { kind: "harvest", target: "food", name: "Thu Lượm Nguồn Dinh Dưỡng", targetCount: 5, part: "grazer_glands", rarity: "thường", gp: 2, minTier: 1 },
    { kind: "kill", target: "horn_predator", name: "Chinh Phục Thú Sừng", targetCount: 2, part: "beetle_horn", rarity: "hiếm", gp: 4, minTier: 1 },
    { kind: "kill", target: "skywing_hunter", name: "Thu Cánh Chuồn Vũ Quang", targetCount: 2, part: "sky_wings", rarity: "hiếm", gp: 4, minTier: 1 },
    { kind: "kill", target: "crystal_mite", name: "Thu Cánh Màng Thạch Tinh", targetCount: 2, part: "bat_wings", rarity: "hiếm", gp: 4, minTier: 1 },
    { kind: "boss", target: "boss", name: "Đánh Bại Thủ Lĩnh Tổ", targetCount: 1, part: "beetle_horn", rarity: "sử thi", gp: 7, minTier: 1 },

    // Nhiệm vụ Phi Sinh Vật / Nguyên Tố (Thức tỉnh theo Bậc Nguy Hiểm!)
    { kind: "kill", target: "magma_frog", name: "🔥 Săn Ếch Dung Nham", targetCount: 2, part: "magma_frog_head", rarity: "hiếm", gp: 5, minTier: 2 },
    { kind: "kill", target: "magma_frog", name: "🔥 Thu Lõi Nham Thạch", targetCount: 2, part: "magma_core_body", rarity: "hiếm", gp: 5, minTier: 2 },
    { kind: "kill", target: "magma_frog", name: "🔥 Tách Túi Lửa Phun Trào", targetCount: 2, part: "flame_sac_tail", rarity: "hiếm", gp: 5, minTier: 2 },
    { kind: "kill", target: "frost_golem", name: "❄️ Đập Vỡ Golem Băng Tinh", targetCount: 2, part: "frost_golem_head", rarity: "sử thi", gp: 6, minTier: 3 },
    { kind: "kill", target: "frost_golem", name: "❄️ Khai Thác Giáp Băng Vĩnh Cửu", targetCount: 2, part: "frost_core_body", rarity: "sử thi", gp: 6, minTier: 3 },
    { kind: "kill", target: "storm_construct", name: "⚡ Bắt Giữ Thực Thể Lôi Quang", targetCount: 2, part: "storm_wings", rarity: "sử thi", gp: 8, minTier: 4 },
    { kind: "boss", target: "boss", name: "⚡ Thanh Trừng Thủ Lĩnh Nguyên Tố", targetCount: 1, part: "tesla_coil_tail", rarity: "sử thi", gp: 9, minTier: 4 },
  ];

  class HybridMissions {
    constructor(evo) {
      this.evo = evo;
      const old = evo.missionState;
      this.board = old && old.seed === evo.currentSeed && Array.isArray(old.board) ? old.board.slice(0, 3) : [];
      this.nextRefreshAt = old?.seed === evo.currentSeed ? Number(old.nextRefreshAt) || 0 : 0;
      this.rotation = old?.seed === evo.currentSeed ? Number(old.rotation) || 0 : 0;
      this.lastKnownTier = evo.getPowerAssessment().threatTier;
      this.tick(Date.now());
    }

    getEligiblePool() {
      const tier = this.evo.getPowerAssessment().threatTier;
      return MISSION_POOL.filter((q) => (q.minTier || 1) <= tier);
    }

    pick(index, usedSignatures = new Set()) {
      const pool = this.getEligiblePool();
      // Ưu tiên chọn mẫu phôi chưa mở cho ô đầu tiên nếu có
      let candidates = pool.filter((q) => !usedSignatures.has(`${q.kind}:${q.target}:${q.part}`));
      if (!candidates.length) candidates = pool;

      if (index === 0) {
        const unowned = candidates.filter((q) => !this.evo.unlockedParts.includes(q.part));
        if (unowned.length) candidates = unowned;
      } else if (index === 2) {
        // Khi mới thức tỉnh kỷ nguyên Nguyên Tố, ưu tiên xuất hiện 1 nhiệm vụ Nguyên Tố ở ô 3
        const elementalUnowned = candidates.filter(
          (q) => parts[q.part]?.isElemental && !this.evo.unlockedParts.includes(q.part)
        );
        if (elementalUnowned.length) candidates = elementalUnowned;
      }

      let h = 2166136261;
      for (const ch of `${this.evo.currentSeed}:${this.rotation}:${index}`) {
        h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
      }
      const chosen = candidates[(h >>> 0) % candidates.length];
      return {
        ...chosen,
        id: `${this.rotation}_${index}_${chosen.part}`,
        progress: 0,
        done: false,
      };
    }

    tick(now) {
      const curTier = this.evo.getPowerAssessment().threatTier;
      const tierAwakened = curTier > (this.lastKnownTier || 1) && curTier >= 2;
      if (tierAwakened) {
        this.lastKnownTier = curTier;
      }

      if (now < this.nextRefreshAt && !tierAwakened && this.board.length > 0) return false;

      const durations = { "thường": 300000, "hiếm": 600000, "sử thi": 900000 };
      if (now >= this.nextRefreshAt) {
        const next = this.nextRefreshAt || now;
        const elapsed = Math.floor(Math.max(0, now - next) / 300000) + 1;
        this.rotation += elapsed;
        this.nextRefreshAt = (this.nextRefreshAt || now) + elapsed * 300000;
      }

      this.board = this.board.filter((q) => !q.done && now < q.expiresAt);
      const used = new Set(this.board.map((q) => `${q.kind}:${q.target}:${q.part}`));

      for (let i = this.board.length; i < 3; i++) {
        const choice = this.pick(i, used);
        used.add(`${choice.kind}:${choice.target}:${choice.part}`);
        choice.expiresAt = now + (durations[choice.rarity] || 300000);
        this.board.push(choice);
      }
      this.persist();
      return true;
    }

    persist() {
      this.evo.missionState = {
        seed: this.evo.currentSeed,
        board: this.board,
        nextRefreshAt: this.nextRefreshAt,
        rotation: this.rotation,
      };
      this.evo.saveToStorage();
    }

    advance(kind, target) {
      const now = Date.now();
      this.tick(now);
      const rewards = [];
      for (const q of this.board) {
        if (q.done || now >= q.expiresAt || q.kind !== kind || (q.target !== target && q.target !== "boss")) {
          continue;
        }
        q.progress = Math.min(q.targetCount, q.progress + 1);
        if (q.progress >= q.targetCount) {
          q.done = true;
          this.evo.genePoints += q.gp;
          const isFirstBlueprint = this.evo.unlockPart(q.part);
          const partName = parts[q.part]?.name || q.part;
          rewards.push(
            isFirstBlueprint
              ? `${q.name}: Đã thu Mẫu Phôi [${partName}] (Hãy về Tổ Nhà chọn CẤY khi Sinh Sản!) +${q.gp} Điểm Gen`
              : `${q.name}: +${q.gp} Điểm Gen (Mẫu [${partName}] đã có sẵn trong kho phôi)`
          );
        }
      }
      this.persist();
      return rewards;
    }
  }

  window.HYBRID_PARTS = parts;
  window.HYBRID_PART_GROUPS = PART_GROUPS;
  window.HYBRID_GROUP_LABELS = GROUP_LABELS;
  window.HybridMissions = HybridMissions;
})();
