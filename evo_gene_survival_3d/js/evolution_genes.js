/**
 * Hệ Thống Loài, Đột Biến Di Truyền & Sinh Sản 2 Bước (js/evolution_genes.js)
 * - SPECIES_CATALOG: 3 loài chơi được (`proto` Nguyên Thuỷ, `venom` Bọ Cạp Độc, `armor` Giáp Thú Sừng)
 *   + các loài để bản sau (`skywing`, `biolum_worm` có `enabled: false`).
 * - MUTATION_CATALOG: 4 đột biến bị động mang theo được mọi loài (`portable: true`)
 *   + 2 đột biến riêng của `venom` (`potent_venom`, `venom_chain`)
 *   + 2 đột biến riêng của `armor` (`thorn_hide`, `horn_crystal`).
 * - Tách rõ `samples[geneKey]` (mẫu gen thu trong đời hiện tại, mất khi chết, reset khi sinh sản)
 *   và `inheritedMutations` (đột biến đã giải mã và truyền qua sinh sản, giữ nguyên khi chết).
 * - Lưu `EVO_GENE_SURVIVAL_3D_SAVE_V2`; nếu phát hiện bản lưu V1 cũ thì bỏ qua và báo toast.
 */
(function () {
  const B = window.BALANCE_CONFIG;

  const GENE_SOURCES = {
    gene_poison: {
      id: "gene_poison",
      name: "Mẫu Gen Độc Tố",
      icon: "☣️",
      color: "#a3e635",
      sourceText: "Thu từ Bọ Cạp Độc Đầm Lầy hoặc Bào Tử Tuyến Độc.",
    },
    gene_carapace: {
      id: "gene_carapace",
      name: "Mẫu Gen Giáp Sừng",
      icon: "🛡️",
      color: "#f59e0b",
      sourceText: "Thu từ Giáp Thú Sừng Đá hoặc Nấm Vỏ Giáp.",
    },
    gene_predator: {
      id: "gene_predator",
      name: "Mẫu Gen Nanh Sừng",
      icon: "⚔️",
      color: "#fb7185",
      sourceText: "Thu từ sinh vật săn mồi hoặc Khoáng Thạch Sừng.",
    },
    gene_biolum: {
      id: "gene_biolum",
      name: "Mẫu Gen Quang Sinh",
      icon: "✨",
      color: "#34d399",
      sourceText: "Thu từ Mầm Thảo Hiền Lành hoặc Quả Sinh Khí.",
    },
    gene_flight: {
      id: "gene_flight",
      name: "Mẫu Gen Cánh Bay (Bản sau)",
      icon: "🦋",
      color: "#38bdf8",
      enabled: false,
      sourceText: "Tính năng loài bay đang tạm khóa cho bản cập nhật sau.",
    },
  };

  const SPECIES_CATALOG = {
    proto: {
      id: "proto",
      name: "Nguyên Thuỷ (Mầm Sinh)",
      icon: "🌱",
      tier: 1,
      enabled: true,
      sourceGene: null,
      unlockSamples: 0,
      roleText: "Loài khởi đầu — cân bằng, chỉ có Đánh Thường, thu mẫu gen để tiến hoá khi sinh sản.",
      baseStats: B.SPECIES_BASE.proto,
      basicSkillId: "proto_basic",
      activeSkillIds: [null, null, null],
      fallbackVariants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Sinh",
        Wings: "Không Cánh",
        Weapon: "Vuốt Sơ Sinh",
      },
    },
    venom: {
      id: "venom",
      name: "Bọ Cạp Độc Đầm Lầy",
      icon: "🦂",
      tier: 2,
      enabled: true,
      sourceGene: "gene_poison",
      unlockSamples: B.REPRODUCTION.speciesUnlockSamples, // 3 mẫu
      roleText: "Sát thủ tầm xa & độc theo thời gian — Chích Đuôi tích độc, Phun Độc tạo vùng, Quét Đuôi đẩy lùi, Bẫy Bào Tử trói chân.",
      baseStats: B.SPECIES_BASE.venom,
      basicSkillId: "venom_basic",
      activeSkillIds: ["venom_spit", "venom_sweep", "venom_trap"],
      fallbackVariants: {
        Head: "Đầu Nanh Độc",
        Body: "Thân Độc Quang",
        Wings: "Không Cánh",
        Weapon: "Đuôi Bọ Cạp Độc",
      },
    },
    armor: {
      id: "armor",
      name: "Giáp Thú Sừng Đá",
      icon: "🦏",
      tier: 2,
      enabled: true,
      sourceGene: "gene_carapace",
      unlockSamples: B.REPRODUCTION.speciesUnlockSamples, // 3 mẫu
      roleText: "Đấu sĩ trâu bò, chặn & kiểm soát — Húc Nhẹ đẩy lùi, Húc Xuyên dash hất tung, Quăng Đá nổ tầm xa, Giậm Chân gây choáng.",
      baseStats: B.SPECIES_BASE.armor,
      basicSkillId: "armor_basic",
      activeSkillIds: ["armor_dash", "armor_throw", "armor_stomp"],
      fallbackVariants: {
        Head: "Đầu Sừng Thiết Giáp",
        Body: "Thân Giáp Gai",
        Wings: "Không Cánh",
        Weapon: "Kiếm Sừng Tinh Thể",
      },
    },
    // Giữ nguyên code liên quan loài bay & quang trùng nhưng đặt enabled: false theo yêu cầu
    skywing: {
      id: "skywing",
      name: "Chuồn Vũ Quang (Bản sau)",
      icon: "🦋",
      tier: 2,
      enabled: false,
      sourceGene: "gene_flight",
      unlockSamples: 3,
      roleText: "Loài bay cơ động (Tạm tắt trong phiên bản này).",
      baseStats: B.SPECIES_BASE.proto,
      basicSkillId: "proto_basic",
      activeSkillIds: [null, null, null],
      fallbackVariants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Sinh",
        Wings: "Cánh Chuồn Quang Học",
        Weapon: "Vuốt Sơ Sinh",
      },
    },
    biolum_worm: {
      id: "biolum_worm",
      name: "Quang Trùng (Bản sau)",
      icon: "✨",
      tier: 2,
      enabled: false,
      sourceGene: "gene_biolum",
      unlockSamples: 3,
      roleText: "Loài phát quang xung điện (Tạm tắt trong phiên bản này).",
      baseStats: B.SPECIES_BASE.proto,
      basicSkillId: "proto_basic",
      activeSkillIds: [null, null, null],
      fallbackVariants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Sinh",
        Wings: "Không Cánh",
        Weapon: "Vuốt Sơ Sinh",
      },
    },
  };

  /**
   * Danh mục Đột Biến Di Truyền (MUTATION_CATALOG) — Mỗi đột biến tối đa Cấp 3
   * - 4 đột biến `portable: true` (mang theo được khi đổi loài, tối đa 3 đột biến)
   * - 2 đột biến gắn riêng `species: "venom"`
   * - 2 đột biến gắn riêng `species: "armor"`
   */
  const MUTATION_CATALOG = {
    resist_toxin: {
      id: "resist_toxin",
      name: "Kháng Độc",
      icon: "🧪",
      portable: true,
      species: null,
      sourceGene: "gene_poison",
      maxLevel: 3,
      desc: (lv) => `+${lv * 10}% Kháng sát thương độc (quái & đầm lầy). [Mang theo mọi loài]`,
    },
    hard_shell: {
      id: "hard_shell",
      name: "Vỏ Giáp Cứng",
      icon: "🛡️",
      portable: true,
      species: null,
      sourceGene: "gene_carapace",
      maxLevel: 3,
      desc: (lv) => `Giảm ${lv * 12}% sát thương vật lý nhận vào và +${lv * 25} HP tối đa. [Mang theo mọi loài]`,
    },
    blood_drain: {
      id: "blood_drain",
      name: "Hấp Huyết",
      icon: "🩸",
      portable: true,
      species: null,
      sourceGene: "gene_predator",
      maxLevel: 3,
      desc: (lv) => `+${lv * 10}% Hút máu khi đánh trúng và +${lv * 6} ATK gốc. [Mang theo mọi loài]`,
    },
    fast_metabolism: {
      id: "fast_metabolism",
      name: "Trao Đổi Chất",
      icon: "⚡",
      portable: true,
      species: null,
      sourceGene: "gene_biolum",
      maxLevel: 3,
      desc: (lv) => `+${lv * 18}% Tốc độ hồi thể lực và giảm ${lv * 12}% tốc độ tiêu hao độ đói. [Mang theo mọi loài]`,
    },

    // Gắn riêng loài venom
    potent_venom: {
      id: "potent_venom",
      name: "Độc Mạnh",
      icon: "☣️",
      portable: false,
      species: "venom",
      sourceGene: "gene_poison",
      maxLevel: 3,
      desc: (lv) => `[Riêng Bọ Cạp Độc] Tăng +${lv * 35}% sát thương độc và mở rộng bán kính vùng độc thêm +${lv * 15}%.`,
    },
    venom_chain: {
      id: "venom_chain",
      name: "Độc Lan Truyền",
      icon: "⛓️",
      portable: false,
      species: "venom",
      sourceGene: "gene_poison",
      maxLevel: 3,
      desc: (lv) => `[Riêng Bọ Cạp Độc] Khi mục tiêu chịu sát thương độc, nọc độc nhảy sang tối đa ${lv} mục tiêu khác trong 6m.`,
    },

    // Gắn riêng loài armor
    thorn_hide: {
      id: "thorn_hide",
      name: "Da Gai",
      icon: "🌵",
      portable: false,
      species: "armor",
      sourceGene: "gene_carapace",
      maxLevel: 3,
      desc: (lv) => `[Riêng Giáp Thú Sừng] Phản lại ${lv * 8}% sát thương cận chiến nhận vào cho kẻ tấn công.`,
    },
    horn_crystal: {
      id: "horn_crystal",
      name: "Sừng Tinh Thể",
      icon: "💎",
      portable: false,
      species: "armor",
      sourceGene: "gene_predator",
      maxLevel: 3,
      desc: (lv) => `[Riêng Giáp Thú Sừng] Kỹ năng [Húc Xuyên] tăng +${lv * 15}% sát thương và +${lv * 1}m cự ly lướt.`,
    },
  };

  /**
   * Quái AI trên bản đồ (Tắt loài bay `skywing_hunter` bằng `enabled: false` theo quy tắc)
   */
  const AI_SPECIES_TEMPLATES = [
    {
      speciesId: "herb_grazer",
      rigSpeciesId: "proto",
      name: "Mầm Thảo Hiền Lành",
      diet: "herbivore",
      biomePref: "lush_meadow",
      enabled: true,
      baseScale: 0.84,
      baseHp: 80,
      baseAtk: 9,
      speed: 5.2,
      epDrop: 45,
      geneDrop: "gene_biolum",
      variants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Sinh",
        Wings: "Không Cánh",
        Weapon: "Vuốt Sơ Sinh",
      },
      tint: "hue-rotate(15deg) saturate(1.15)",
    },
    {
      speciesId: "armored_beetle",
      rigSpeciesId: "armor",
      name: "Giáp Thú Sừng Đá",
      diet: "omnivore",
      biomePref: "windswept_crags",
      enabled: true,
      baseScale: 1.06,
      baseHp: 145,
      baseAtk: 16,
      speed: 4.8,
      epDrop: 65,
      geneDrop: "gene_carapace",
      specialSkillId: "enemy_armor_charge",
      variants: {
        Head: "Đầu Sừng Thiết Giáp",
        Body: "Thân Giáp Gai",
        Wings: "Không Cánh",
        Weapon: "Kiếm Sừng Tinh Thể",
      },
      tint: "none",
    },
    {
      speciesId: "venom_stalker",
      rigSpeciesId: "venom",
      name: "Bọ Cạp Độc Đầm Lầy",
      diet: "carnivore",
      biomePref: "toxic_marsh",
      enabled: true,
      baseScale: 1.0,
      baseHp: 115,
      baseAtk: 15,
      poisonAtk: 3,
      speed: 5.8,
      epDrop: 70,
      geneDrop: "gene_poison",
      specialSkillId: "enemy_venom_spit",
      variants: {
        Head: "Đầu Nanh Độc",
        Body: "Thân Độc Quang",
        Wings: "Không Cánh",
        Weapon: "Đuôi Bọ Cạp Độc",
      },
      tint: "none",
    },
    {
      speciesId: "horn_predator",
      rigSpeciesId: "armor",
      name: "Thú Sừng Săn Mồi",
      diet: "apex",
      biomePref: "windswept_crags",
      enabled: true,
      baseScale: 1.24,
      baseHp: 195,
      baseAtk: 22,
      speed: 5.6,
      epDrop: 105,
      geneDrop: "gene_predator",
      specialSkillId: "enemy_armor_charge",
      variants: {
        Head: "Đầu Sừng Thiết Giáp",
        Body: "Thân Độc Quang",
        Wings: "Không Cánh",
        Weapon: "Kiếm Sừng Tinh Thể",
      },
      tint: "hue-rotate(-30deg) saturate(1.2)",
    },
    {
      speciesId: "skywing_hunter",
      rigSpeciesId: "proto",
      name: "Chuồn Vũ Quang",
      diet: "omnivore",
      biomePref: "windswept_crags",
      enabled: false, // Tắt theo yêu cầu Để bản sau
      baseScale: 0.96,
      baseHp: 95,
      baseAtk: 15,
      isFlier: true,
      speed: 7.2,
      epDrop: 62,
      geneDrop: "gene_flight",
      variants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Sinh",
        Wings: "Cánh Chuồn Quang Học",
        Weapon: "Vuốt Sơ Sinh",
      },
      tint: "none",
    },
  ];

  class EvolutionGeneManager {
    constructor() {
      this.STORAGE_KEY = B.SAVE_KEY_V2;
      this.LEGACY_KEY_V1 = B.SAVE_KEY_V1;
      this.MAX_BODY_SCALE = B.GROWTH.maxBodyScale;
      this.MIN_NEWBORN_SCALE = B.GROWTH.minNewbornScale;
      this.v1SkippedNotice = false;
      this.resetToFreshLineage();
    }

    generateNewSeed(genNumber) {
      const randHex = Math.floor(100000 + Math.random() * 899999);
      return `EVO-G${genNumber}-${randHex}`;
    }

    resetToFreshLineage(customSeed) {
      this.generation = 1;
      this.currentSeed = customSeed || this.generateNewSeed(1);
      this.speciesId = "proto";
      this.inheritedEP = 0;
      this.currentLifeEP = 0;

      // Mẫu gen thu thập trong đời hiện tại (chưa giải mã; sẽ mất nếu chết, dùng để mở loài & đột biến khi sinh sản)
      this.samples = {
        gene_poison: 0,
        gene_carapace: 0,
        gene_predator: 0,
        gene_biolum: 0,
      };

      // Đột biến đã truyền qua sinh sản: { mutationId: level (1..3) }
      this.inheritedMutations = {};

      this.lastRegressionLostEP = 0;
      this.lastTransitionType = "initial";
      this.lastTransitionReason = "Khởi đầu dòng giống Nguyên Thuỷ (Thế hệ #1)";
      this.antiFarmTracker = {};
      this.generationHistory = [];
    }

    getCurrentSpecies() {
      return SPECIES_CATALOG[this.speciesId] || SPECIES_CATALOG.proto;
    }

    getTotalEP() {
      return this.inheritedEP + this.currentLifeEP;
    }

    getMutationLevel(mutId) {
      return Number(this.inheritedMutations[mutId]) || 0;
    }

    /**
     * Tính toán toàn bộ hiệu ứng bị động từ `inheritedMutations` đang sở hữu
     */
    getPassiveBonuses() {
      const resistLv = this.getMutationLevel("resist_toxin");
      const shellLv = this.getMutationLevel("hard_shell");
      const bloodLv = this.getMutationLevel("blood_drain");
      const metabLv = this.getMutationLevel("fast_metabolism");
      const potentLv = this.speciesId === "venom" ? this.getMutationLevel("potent_venom") : 0;
      const chainLv = this.speciesId === "venom" ? this.getMutationLevel("venom_chain") : 0;
      const thornLv = this.speciesId === "armor" ? this.getMutationLevel("thorn_hide") : 0;
      const crystalLv = this.speciesId === "armor" ? this.getMutationLevel("horn_crystal") : 0;

      const activePassives = [];
      for (const [mid, lv] of Object.entries(this.inheritedMutations)) {
        if (!lv || lv <= 0) continue;
        const mDef = MUTATION_CATALOG[mid];
        if (!mDef) continue;
        if (mDef.species && mDef.species !== this.speciesId) continue;
        activePassives.push({
          id: mid,
          level: lv,
          icon: mDef.icon,
          name: `${mDef.name} Cấp ${lv}`,
          portable: mDef.portable,
          detail: mDef.desc(lv),
        });
      }

      return {
        poisonResistPct: resistLv * 10,
        physDamageReductionPct: shellLv * 12,
        bonusHp: shellLv * 25,
        lifestealPct: bloodLv * 10,
        bonusAtk: bloodLv * 6,
        staminaRegenMultiplier: 1 + metabLv * 0.18,
        hungerDrainMultiplier: Math.max(0.45, 1 - metabLv * 0.12),
        poisonDamageMultiplier: 1 + potentLv * 0.35,
        poisonZoneRadiusMultiplier: 1 + potentLv * 0.15,
        venomChainTargets: chainLv,
        thornReflectPct: thornLv * 8,
        hornCrystalLv: crystalLv,
        activePassives,
      };
    }

    /**
     * Trả về thông số hiệu lực của skill sau khi áp dụng đột biến gắn loài (không sửa dữ liệu gốc)
     */
    getEffectiveSkillParams(skillId) {
      const base = B.SKILLS[skillId];
      if (!base) return null;
      const copy = { ...base };
      const passives = this.getPassiveBonuses();

      if (skillId === "venom_basic" || skillId === "venom_spit" || skillId === "venom_trap") {
        if (copy.poisonDmgPerSec) {
          copy.poisonDmgPerSec = Number((copy.poisonDmgPerSec * passives.poisonDamageMultiplier).toFixed(2));
        }
        if (copy.zoneTickDamage) {
          copy.zoneTickDamage = Number((copy.zoneTickDamage * passives.poisonDamageMultiplier).toFixed(2));
        }
        if (copy.zoneRadius) {
          copy.zoneRadius = Number((copy.zoneRadius * passives.poisonZoneRadiusMultiplier).toFixed(2));
        }
      }

      if (skillId === "armor_dash" && passives.hornCrystalLv > 0) {
        const lv = passives.hornCrystalLv;
        copy.atkMult = Number((copy.atkMult * (1 + 0.15 * lv)).toFixed(3));
        copy.dashDistance = Number((copy.dashDistance + 1.0 * lv).toFixed(2));
        copy.dashSpeed = Number((copy.dashDistance / copy.dashDuration).toFixed(2));
      }

      return copy;
    }

    getGrowthMetrics() {
      const totalEP = this.getTotalEP();
      const sp = this.getCurrentSpecies();
      const maturationEP = this.currentLifeEP + this.inheritedEP * 0.35;
      const stage = Math.min(B.GROWTH.maxStage, 1 + Math.floor(maturationEP / B.GROWTH.epPerStage));
      const nextStageEP = stage * B.GROWTH.epPerStage;
      const prevStageEP = (stage - 1) * B.GROWTH.epPerStage;
      const stageProgressPct = Math.min(
        100,
        Math.max(0, ((maturationEP - prevStageEP) / Math.max(1, nextStageEP - prevStageEP)) * 100)
      );

      const ancestorSizeOffset = Math.min(0.18, (1 - Math.exp(-this.inheritedEP / 600)) * 0.18);
      const lifeGrowth = (1 - Math.exp(-this.currentLifeEP / 240)) * 0.69;
      const bodyScale = Math.min(
        this.MAX_BODY_SCALE,
        Number((this.MIN_NEWBORN_SCALE + ancestorSizeOffset + lifeGrowth).toFixed(3))
      );

      let stageLabel = "Ấu Trùng Sơ Sinh";
      if (stage >= 2 && stage < 4) stageLabel = "Cá Thể Trưởng Thành";
      else if (stage >= 4 && stage < 7) stageLabel = "Thể Tiến Hoá Cao Cấp";
      else if (stage >= 7) stageLabel = "Đỉnh Tiến Hoá Cổ Đại";

      const ancestorBonusMult = 1 + (1 - Math.exp(-this.inheritedEP / 800)) * 0.55;
      const passives = this.getPassiveBonuses();

      const maxHp = Math.round(
        (sp.baseStats.baseHp + (stage - 1) * 22) * ancestorBonusMult + passives.bonusHp
      );
      const baseAtk = Math.round(
        (sp.baseStats.baseAtk + (stage - 1) * 3.5) * ancestorBonusMult + passives.bonusAtk
      );
      const maxStamina = Math.round(sp.baseStats.maxStamina + (stage - 1) * 10);

      return {
        totalEP,
        maturationEP: Math.round(maturationEP),
        stage,
        stageLabel,
        stageProgressPct: Math.round(stageProgressPct),
        nextStageEP,
        bodyScale,
        maxHp,
        baseAtk,
        maxStamina,
        baseSpeed: sp.baseStats.baseSpeed,
        ancestorBonusPct: Math.round((ancestorBonusMult - 1) * 100),
      };
    }

    getPlayerGroupBlockVariants() {
      const sp = this.getCurrentSpecies();
      return { ...sp.fallbackVariants };
    }

    /**
     * Thu mẫu gen trong đời hiện tại kèm cơ chế chống farm theo ô 22 đơn vị
     */
    addGeneSampleWithAntiFarm(geneKey, sourceSignature, rawSamples = 1) {
      if (!GENE_SOURCES[geneKey] || GENE_SOURCES[geneKey].enabled === false) {
        return { addedSamples: 0, antiFarmBlocked: false };
      }
      const count = this.antiFarmTracker[sourceSignature] || 0;
      this.antiFarmTracker[sourceSignature] = count + 1;

      if (count >= B.GROWTH.antiFarmMaxHarvestsPerCell) {
        return {
          addedSamples: 0,
          antiFarmBlocked: true,
          reason: "Nguồn mẫu gen tại ô 22m này đã cạn (Chống farm tại chỗ). Hãy di chuyển sang vùng khác!",
        };
      }

      this.samples[geneKey] = (this.samples[geneKey] || 0) + rawSamples;
      this.saveToStorage();
      return {
        addedSamples: rawSamples,
        totalForGene: this.samples[geneKey],
        antiFarmBlocked: false,
        geneName: GENE_SOURCES[geneKey].name,
      };
    }

    getTotalCurrentSamples() {
      return Object.values(this.samples).reduce((acc, v) => acc + (Number(v) || 0), 0);
    }

    /**
     * Kiểm tra 4 điều kiện Sinh Sản:
     * 1. currentLifeEP >= 200
     * 2. hunger >= 60
     * 3. Đứng trong bán kính 6m của một Tổ Sinh Sản
     * 4. Không bị sát thương trong 5s gần nhất
     */
    evaluateReproductionState(player, nests, nowSec) {
      const req = B.REPRODUCTION;
      const epOk = this.currentLifeEP >= req.minLifeEP;
      const hungerOk = player.hunger >= req.minHunger;

      let minNestDist = Infinity;
      for (const n of nests || []) {
        const d = Math.hypot(player.x - n.x, player.z - n.z);
        if (d < minNestDist) minNestDist = d;
      }
      const nestOk = minNestDist <= req.nestRadius;

      const timeSinceHit = nowSec - (player.lastDamagedAt || -999);
      const combatOk = timeSinceHit >= req.noDamageSeconds;

      const missing = [];
      if (!epOk) missing.push(`${this.currentLifeEP}/${req.minLifeEP} EP`);
      if (!hungerOk) missing.push(`Đói ${Math.floor(player.hunger)}/${req.minHunger}%`);
      if (!nestOk) missing.push(`Cách Tổ ${Math.ceil(minNestDist)}m (>6m)`);
      if (!combatOk) missing.push(`Đang giao tranh (${Math.ceil(req.noDamageSeconds - timeSinceHit)}s)`);

      return {
        canReproduce: epOk && hungerOk && nestOk && combatOk,
        epOk,
        hungerOk,
        nestOk,
        combatOk,
        minNestDist,
        timeSinceHit,
        missingText: missing.join(" | "),
      };
    }

    /**
     * Bước 4a — Lấy danh sách loài con có thể chọn khi Sinh Sản:
     * - Loài hiện tại luôn chọn được.
     * - Các loài đã bật (`enabled: true`) khác nếu `samples[sourceGene] >= 3` trong đời này.
     * - Nếu đã rời `proto` (đang là `venom` hoặc `armor`), không quay lại `proto`.
     */
    getOffspringSpeciesChoices() {
      const choices = [];
      for (const sp of Object.values(SPECIES_CATALOG)) {
        if (!sp.enabled) continue;
        if (sp.id === "proto" && this.speciesId !== "proto") {
          continue; // Không quay lại proto
        }
        const isCurrent = sp.id === this.speciesId;
        const curSamples = sp.sourceGene ? this.samples[sp.sourceGene] || 0 : 0;
        const unlockedBySamples = sp.sourceGene ? curSamples >= sp.unlockSamples : true;
        const canSelect = isCurrent || unlockedBySamples;

        choices.push({
          species: sp,
          isCurrent,
          curSamples,
          needSamples: sp.unlockSamples,
          canSelect,
        });
      }
      return choices;
    }

    /**
     * Bước 4b — Rút 3 đột biến hợp lệ cho loài con `chosenSpeciesId`:
     * - Lấy các đột biến hợp lệ với loài vừa chọn (`portable: true` hoặc `species === chosenSpeciesId`)
     *   có `samples[sourceGene] >= 2` và chưa đạt cấp tối đa (3).
     * - Nếu thiếu dưới 3 lựa chọn, bù bằng đột biến `portable` ngẫu nhiên (chưa max cấp, hoặc bất kỳ nếu đã max)
     *   để luôn có đủ 3 lựa chọn.
     */
    roll3MutationsForOffspring(chosenSpeciesId) {
      const reqSamples = B.REPRODUCTION.mutationSourceSamples; // 2 mẫu
      const qualifiedPool = [];
      const fallbackPortablePool = [];

      for (const mDef of Object.values(MUTATION_CATALOG)) {
        const validForSpecies = mDef.portable || mDef.species === chosenSpeciesId;
        if (!validForSpecies) continue;

        const curLv = this.getMutationLevel(mDef.id);
        const hasEnoughSamples = (this.samples[mDef.sourceGene] || 0) >= reqSamples;

        if (hasEnoughSamples && curLv < mDef.maxLevel) {
          qualifiedPool.push(mDef);
        } else if (mDef.portable && curLv < mDef.maxLevel) {
          fallbackPortablePool.push(mDef);
        } else if (mDef.portable) {
          fallbackPortablePool.push(mDef);
        }
      }

      // Shuffle helper
      const shuffle = (arr) => {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
      };

      const picked = [];
      for (const m of shuffle(qualifiedPool)) {
        if (picked.length < 3 && !picked.some((p) => p.id === m.id)) {
          picked.push(m);
        }
      }
      for (const m of shuffle(fallbackPortablePool)) {
        if (picked.length < 3 && !picked.some((p) => p.id === m.id)) {
          picked.push(m);
        }
      }
      // In case all portable were already in picked or maxed, pad from any valid species mutation
      if (picked.length < 3) {
        for (const m of Object.values(MUTATION_CATALOG)) {
          if ((m.portable || m.species === chosenSpeciesId) && !picked.some((p) => p.id === m.id)) {
            picked.push(m);
            if (picked.length === 3) break;
          }
        }
      }

      return picked.map((mDef) => {
        const curLv = this.getMutationLevel(mDef.id);
        const nextLv = Math.min(mDef.maxLevel, curLv + 1);
        const fromSamples = (this.samples[mDef.sourceGene] || 0) >= reqSamples;
        return {
          mutation: mDef,
          currentLevel: curLv,
          nextLevel: nextLv,
          isMaxed: curLv >= mDef.maxLevel,
          fromSamples,
        };
      });
    }

    /**
     * Thực hiện chuyển giao Sinh Sản sau khi người chơi hoàn tất 2 bước chọn:
     * - Nếu đổi loài (`targetSpeciesId !== this.speciesId`):
     *   Giữ tối đa 3 đột biến `portable` (ưu tiên cấp cao nhất); bỏ các đột biến gắn loài cũ (ghi vào lịch sử).
     * - Nếu giữ nguyên loài:
     *   Giữ tất cả đột biến, tối đa 5 đột biến; nếu vượt quá 5 thì bỏ 1 đột biến do người chơi chỉ định (`discardMutationId`).
     * - Sau đó cộng/nâng cấp đột biến vừa chọn `chosenMutationId` (+1 cấp, tối đa cấp 3).
     * - Seed mới, giữ 100% EP, reset `samples` về 0, `generation + 1`.
     */
    completeReproduction(targetSpeciesId, chosenMutationId, discardMutationId = null, customNewSeed = null) {
      const prevSpeciesId = this.speciesId;
      const isSwitchingSpecies = targetSpeciesId !== prevSpeciesId;
      const totalBefore = this.getTotalEP();
      const droppedMutationsLog = [];

      const nextMutations = {};

      if (isSwitchingSpecies) {
        // Lọc các đột biến portable hiện có, sắp xếp theo cấp giảm dần, lấy tối đa 3
        const portables = [];
        for (const [mid, lv] of Object.entries(this.inheritedMutations)) {
          if (!lv || lv <= 0) continue;
          const mDef = MUTATION_CATALOG[mid];
          if (!mDef) continue;
          if (mDef.portable) {
            portables.push({ id: mid, lv, name: mDef.name });
          } else {
            droppedMutationsLog.push(`${mDef.name} Cấp ${lv} (gắn loài cũ)`);
          }
        }
        portables.sort((a, b) => b.lv - a.lv);

        // Nếu đột biến mới chọn là portable và chưa có trong top 3, dành 1 chỗ nếu cần
        const maxKeep = B.REPRODUCTION.maxPortableOnSwitch; // 3
        for (let i = 0; i < portables.length; i++) {
          if (i < maxKeep) {
            nextMutations[portables[i].id] = portables[i].lv;
          } else {
            droppedMutationsLog.push(`${portables[i].name} Cấp ${portables[i].lv} (vượt trần 3 bị động khi đổi loài)`);
          }
        }
      } else {
        // Giữ loài: chép toàn bộ đột biến hiện tại
        for (const [mid, lv] of Object.entries(this.inheritedMutations)) {
          if (lv > 0 && MUTATION_CATALOG[mid]) {
            nextMutations[mid] = lv;
          }
        }
      }

      // Áp dụng đột biến được chọn ở Bước 2
      if (chosenMutationId && MUTATION_CATALOG[chosenMutationId]) {
        const mDef = MUTATION_CATALOG[chosenMutationId];
        const curLv = nextMutations[chosenMutationId] || 0;
        nextMutations[chosenMutationId] = Math.min(mDef.maxLevel, curLv + 1);

        // Kiểm tra trần sau khi thêm đột biến mới
        const keys = Object.keys(nextMutations);
        if (isSwitchingSpecies && mDef.portable) {
          // Nếu đổi loài mà tổng số đột biến portable vượt 3, bỏ cái thấp nhất không phải cái vừa chọn
          const pKeys = keys.filter((k) => MUTATION_CATALOG[k]?.portable);
          if (pKeys.length > B.REPRODUCTION.maxPortableOnSwitch) {
            const victim =
              discardMutationId && nextMutations[discardMutationId] && discardMutationId !== chosenMutationId
                ? discardMutationId
                : pKeys.filter((k) => k !== chosenMutationId).sort((a, b) => nextMutations[a] - nextMutations[b])[0];
            if (victim) {
              droppedMutationsLog.push(`${MUTATION_CATALOG[victim].name} Cấp ${nextMutations[victim]}`);
              delete nextMutations[victim];
            }
          }
        } else if (!isSwitchingSpecies && keys.length > B.REPRODUCTION.maxMutationsSameSpecies) {
          const victim =
            discardMutationId && nextMutations[discardMutationId] && discardMutationId !== chosenMutationId
              ? discardMutationId
              : keys.filter((k) => k !== chosenMutationId).sort((a, b) => nextMutations[a] - nextMutations[b])[0];
          if (victim) {
            droppedMutationsLog.push(`${MUTATION_CATALOG[victim].name} Cấp ${nextMutations[victim]}`);
            delete nextMutations[victim];
          }
        }
      }

      const chosenMutName =
        chosenMutationId && MUTATION_CATALOG[chosenMutationId]
          ? `${MUTATION_CATALOG[chosenMutationId].name} (Cấp ${nextMutations[chosenMutationId]})`
          : "Không có";

      const spBeforeName = SPECIES_CATALOG[prevSpeciesId]?.name || prevSpeciesId;
      const spAfterName = SPECIES_CATALOG[targetSpeciesId]?.name || targetSpeciesId;

      this.generationHistory.unshift({
        generation: this.generation,
        seed: this.currentSeed,
        outcome: isSwitchingSpecies
          ? `Sinh sản & Tiến hoá loài: ${spBeforeName} → ${spAfterName}`
          : `Sinh sản duy trì loài: ${spAfterName}`,
        epBefore: totalBefore,
        epInherited: totalBefore,
        epLost: 0,
        chosenMutation: chosenMutName,
        droppedMutations: droppedMutationsLog,
      });
      if (this.generationHistory.length > 15) this.generationHistory.pop();

      this.generation += 1;
      this.speciesId = targetSpeciesId;
      this.inheritedEP = totalBefore;
      this.currentLifeEP = 0;
      this.inheritedMutations = nextMutations;
      this.samples = { gene_poison: 0, gene_carapace: 0, gene_predator: 0, gene_biolum: 0 };
      this.antiFarmTracker = {};
      this.lastRegressionLostEP = 0;
      this.lastTransitionType = "reproduce";
      this.lastTransitionReason = `Sinh sản sang Thế hệ #${this.generation} (${spAfterName}): Kế thừa 100% EP (${totalBefore} EP), nhận đột biến [${chosenMutName}]${
        droppedMutationsLog.length ? `, loại bỏ: ${droppedMutationsLog.join(", ")}` : ""
      }.`;
      this.currentSeed = customNewSeed || this.generateNewSeed(this.generation);

      this.saveToStorage();
      return {
        generation: this.generation,
        newSeed: this.currentSeed,
        speciesId: this.speciesId,
        speciesName: spAfterName,
        epInherited: totalBefore,
        chosenMutName,
        droppedMutationsLog,
      };
    }

    /**
     * Khi Chết (triggerDeathTransition):
     * - Mất đúng 20% tổng EP (kế thừa 80% EP).
     * - Xoá toàn bộ `samples` (mẫu gen chưa giải mã trong đời đó).
     * - Giữ nguyên 100% `inheritedMutations` (đột biến đã truyền) và `speciesId` hiện tại.
     * - Sang Thế hệ +1 với Seed mới.
     */
    triggerDeathTransition(newSeedOptional) {
      const totalBefore = this.getTotalEP();
      const lost20Pct = Math.round(totalBefore * B.DEATH.epLossRatio);
      const retained80Pct = totalBefore - lost20Pct;
      const lostSamplesCount = this.getTotalCurrentSamples();
      const keptMutCount = Object.keys(this.inheritedMutations).length;

      this.generationHistory.unshift({
        generation: this.generation,
        seed: this.currentSeed,
        outcome: `Tử vong (-20% EP, mất ${lostSamplesCount} mẫu gen chưa giải mã)`,
        epBefore: totalBefore,
        epInherited: retained80Pct,
        epLost: lost20Pct,
        chosenMutation: `Giữ ${keptMutCount} đột biến đã truyền`,
        droppedMutations: [],
      });
      if (this.generationHistory.length > 15) this.generationHistory.pop();

      this.generation += 1;
      this.inheritedEP = retained80Pct;
      this.currentLifeEP = 0;
      this.samples = { gene_poison: 0, gene_carapace: 0, gene_predator: 0, gene_biolum: 0 };
      this.antiFarmTracker = {};
      this.lastRegressionLostEP = lost20Pct;
      this.lastTransitionType = "death";
      this.lastTransitionReason = `Tử vong ở Thế hệ #${this.generation - 1}: Mất 20% EP (-${lost20Pct} EP) & ${lostSamplesCount} mẫu gen chưa giải mã; Giữ 80% EP (${retained80Pct} EP), loài [${this.getCurrentSpecies().name}] & ${keptMutCount} đột biến đã truyền.`;
      this.currentSeed = newSeedOptional || this.generateNewSeed(this.generation);

      this.saveToStorage();
      return {
        generation: this.generation,
        newSeed: this.currentSeed,
        epBefore: totalBefore,
        epLost: lost20Pct,
        epInherited: retained80Pct,
        lostSamplesCount,
        keptMutCount,
      };
    }

    saveToStorage() {
      try {
        const payload = {
          version: 2,
          generation: this.generation,
          currentSeed: this.currentSeed,
          speciesId: this.speciesId,
          inheritedEP: this.inheritedEP,
          currentLifeEP: this.currentLifeEP,
          samples: this.samples,
          inheritedMutations: this.inheritedMutations,
          lastRegressionLostEP: this.lastRegressionLostEP,
          lastTransitionType: this.lastTransitionType,
          lastTransitionReason: this.lastTransitionReason,
          generationHistory: this.generationHistory,
        };
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify(payload));
        return true;
      } catch (err) {
        console.warn("Không thể lưu tiến trình V2 vào localStorage:", err);
        return false;
      }
    }

    loadFromStorage() {
      try {
        // Kiểm tra nếu có save V1 cũ mà chưa có V2 thì bỏ qua và đánh dấu báo toast
        const rawV2 = localStorage.getItem(this.STORAGE_KEY);
        const rawV1 = localStorage.getItem(this.LEGACY_KEY_V1);

        if (!rawV2) {
          if (rawV1) {
            this.v1SkippedNotice = true;
            localStorage.removeItem(this.LEGACY_KEY_V1);
          }
          return false;
        }

        const data = JSON.parse(rawV2);
        if (!data || data.version !== 2) return false;

        this.generation = Number(data.generation) || 1;
        this.currentSeed = data.currentSeed || this.generateNewSeed(this.generation);
        this.speciesId = SPECIES_CATALOG[data.speciesId]?.enabled ? data.speciesId : "proto";
        this.inheritedEP = Number(data.inheritedEP) || 0;
        this.currentLifeEP = Number(data.currentLifeEP) || 0;

        this.samples = {
          gene_poison: Number(data.samples?.gene_poison) || 0,
          gene_carapace: Number(data.samples?.gene_carapace) || 0,
          gene_predator: Number(data.samples?.gene_predator) || 0,
          gene_biolum: Number(data.samples?.gene_biolum) || 0,
        };

        this.inheritedMutations = {};
        if (data.inheritedMutations && typeof data.inheritedMutations === "object") {
          for (const [mid, lv] of Object.entries(data.inheritedMutations)) {
            if (MUTATION_CATALOG[mid] && Number(lv) > 0) {
              this.inheritedMutations[mid] = Math.min(MUTATION_CATALOG[mid].maxLevel, Number(lv));
            }
          }
        }

        this.lastRegressionLostEP = Number(data.lastRegressionLostEP) || 0;
        this.lastTransitionType = data.lastTransitionType || "initial";
        this.lastTransitionReason = data.lastTransitionReason || "Đã khôi phục bản lưu V2";
        this.generationHistory = Array.isArray(data.generationHistory) ? data.generationHistory : [];
        return true;
      } catch (err) {
        console.warn("Lỗi đọc localStorage V2:", err);
        return false;
      }
    }
  }

  window.GENE_SOURCES = GENE_SOURCES;
  window.SPECIES_CATALOG = SPECIES_CATALOG;
  window.MUTATION_CATALOG = MUTATION_CATALOG;
  window.AI_SPECIES_TEMPLATES = AI_SPECIES_TEMPLATES;
  window.EvolutionGeneManager = EvolutionGeneManager;
})();
