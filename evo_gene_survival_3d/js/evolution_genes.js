/**
 * Hệ Thống Nguồn Gen, Danh Mục Đột Biến Di Truyền & Quần Thể Sinh Vật / Phi Sinh Vật (js/evolution_genes.js)
 * - Mở rộng 8 nguồn gen (Sinh học + Nguyên tố Phi sinh vật: Lửa Dung Nham, Băng Tinh, Lôi Quang).
 * - 12 nhánh Đột Biến Bị Động tối đa Cấp 3.
 * - 10 loài cư dân thế giới (7 loài sinh học + 3 loài phi sinh vật thức tỉnh theo Bậc Nguy Hiểm của Player).
 */
(function () {
  const B = window.BALANCE_CONFIG;

  const GENE_SOURCES = {
    gene_poison: {
      id: "gene_poison",
      name: "Mẫu Gen Độc Tố",
      icon: "☣️",
      color: "#a3e635",
      enabled: true,
      sourceText: "Thu từ Bọ Cạp Độc, Bào Trùng Đầm Lầy hoặc Bào Tử Tuyến Độc.",
    },
    gene_carapace: {
      id: "gene_carapace",
      name: "Mẫu Gen Giáp Sừng",
      icon: "🛡️",
      color: "#f59e0b",
      enabled: true,
      sourceText: "Thu từ Giáp Thú Sừng Đá, Bọ Thạch Tinh hoặc Nấm Vỏ Giáp.",
    },
    gene_predator: {
      id: "gene_predator",
      name: "Mẫu Gen Nanh Sừng",
      icon: "⚔️",
      color: "#fb7185",
      enabled: true,
      sourceText: "Thu từ Thú Sừng Săn Mồi hoặc Khoáng Thạch Sừng.",
    },
    gene_biolum: {
      id: "gene_biolum",
      name: "Mẫu Gen Quang Sinh",
      icon: "✨",
      color: "#34d399",
      enabled: true,
      sourceText: "Thu từ Mầm Thảo Hiền Lành hoặc Quả Sinh Khí.",
    },
    gene_flight: {
      id: "gene_flight",
      name: "Mẫu Gen Cánh Vũ",
      icon: "🦋",
      color: "#38bdf8",
      enabled: true,
      sourceText: "Thu từ Chuồn Vũ Quang hoặc Tinh Thể Lông Vũ.",
    },
    gene_magma: {
      id: "gene_magma",
      name: "Tinh Hạch Dung Nham",
      icon: "🔥",
      color: "#f97316",
      enabled: true,
      sourceText: "Thu từ Ếch Dung Nham (Phi sinh vật mở ở Bậc Nguy Hiểm ≥ 2).",
    },
    gene_frost: {
      id: "gene_frost",
      name: "Tinh Hạch Băng Vĩnh Cửu",
      icon: "❄️",
      color: "#7dd3fc",
      enabled: true,
      sourceText: "Thu từ Golem Băng Tinh (Phi sinh vật mở ở Bậc Nguy Hiểm ≥ 3).",
    },
    gene_storm: {
      id: "gene_storm",
      name: "Tinh Hạch Lôi Quang",
      icon: "⚡",
      color: "#fde047",
      enabled: true,
      sourceText: "Thu từ Thực Thể Lôi Quang (Phi sinh vật mở ở Bậc Nguy Hiểm ≥ 4).",
    },
  };

  const SPECIES_CATALOG = {
    proto: {
      id: "proto",
      name: "Dòng Lai Tiến Hoá",
      icon: "🧬",
      tier: 1,
      enabled: true,
      sourceGene: null,
      unlockSamples: 0,
      roleText: "Dòng lai duy nhất của người chơi — làm nhiệm vụ thu Mẫu Phôi, chọn cấy bộ phận mới khi Sinh Sản tại Tổ Nhà.",
      baseStats: B.SPECIES_BASE.proto,
      basicSkillId: "proto_basic",
      activeSkillIds: [null, null, null],
      fallbackVariants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Sinh",
        Wings: "Không Cánh",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
    },
    venom: {
      id: "venom",
      name: "Bọ Cạp Độc Đầm Lầy",
      icon: "🦂",
      tier: 2,
      enabled: true,
      sourceGene: "gene_poison",
      unlockSamples: B.REPRODUCTION.speciesUnlockSamples,
      roleText: "Nguồn cung cấp gen độc tố và bộ phận chích nọc.",
      baseStats: B.SPECIES_BASE.venom,
      basicSkillId: "venom_basic",
      activeSkillIds: ["venom_spit", "venom_sweep", "venom_trap"],
      fallbackVariants: {
        Head: "Đầu Nanh Độc",
        Body: "Thân Độc Quang",
        Wings: "Không Cánh",
        Tail: "Đuôi Nọc Bọ Cạp",
        Weapon: "Không Vũ Khí",
      },
    },
    armor: {
      id: "armor",
      name: "Giáp Thú Sừng Đá",
      icon: "🦏",
      tier: 2,
      enabled: true,
      sourceGene: "gene_carapace",
      unlockSamples: B.REPRODUCTION.speciesUnlockSamples,
      roleText: "Nguồn cung cấp giáp gai và sừng húc thiết giáp.",
      baseStats: B.SPECIES_BASE.armor,
      basicSkillId: "armor_basic",
      activeSkillIds: ["armor_dash", "armor_throw", "armor_stomp"],
      fallbackVariants: {
        Head: "Đầu Sừng Thiết Giáp",
        Body: "Thân Giáp Gai",
        Wings: "Không Cánh",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
    },
  };

  /**
   * 12 Nhánh Đột Biến Di Truyền Bị Động (Tối đa Cấp 3 mỗi nhánh)
   * Bắt buộc đã từng cấy ít nhất 1 bộ phận thuộc hệ gen nguồn qua Sinh Sản mới được nâng cấp!
   */
  const MUTATION_CATALOG = {
    resist_toxin: {
      id: "resist_toxin",
      name: "Kháng Độc & Nhiệt",
      icon: "🧪",
      portable: true,
      species: null,
      sourceGene: "gene_poison",
      maxLevel: 3,
      desc: (lv) => `+${lv * 12}% Kháng sát thương Độc, Lửa đốt và môi trường Đầm Lầy.`,
    },
    hard_shell: {
      id: "hard_shell",
      name: "Vỏ Giáp Cứng",
      icon: "🛡️",
      portable: true,
      species: null,
      sourceGene: "gene_carapace",
      maxLevel: 3,
      desc: (lv) => `Giảm ${lv * 11}% sát thương trực tiếp nhận vào và +${lv * 30} HP tối đa.`,
    },
    blood_drain: {
      id: "blood_drain",
      name: "Hấp Huyết Săn Mồi",
      icon: "🩸",
      portable: true,
      species: null,
      sourceGene: "gene_predator",
      maxLevel: 3,
      desc: (lv) => `+${lv * 10}% Hút máu khi gây sát thương và +${lv * 6} ATK gốc.`,
    },
    fast_metabolism: {
      id: "fast_metabolism",
      name: "Trao Đổi Chất",
      icon: "⚡",
      portable: true,
      species: null,
      sourceGene: "gene_biolum",
      maxLevel: 3,
      desc: (lv) => `+${lv * 18}% Tốc độ hồi thể lực và giảm ${lv * 12}% tốc độ đói.`,
    },
    potent_venom: {
      id: "potent_venom",
      name: "Độc Tố Đậm Đặc",
      icon: "☣️",
      portable: false,
      species: "venom",
      sourceGene: "gene_poison",
      maxLevel: 3,
      desc: (lv) => `Tăng +${lv * 35}% sát thương Độc và mở rộng bán kính vùng độc +${lv * 15}%.`,
    },
    venom_chain: {
      id: "venom_chain",
      name: "Độc Lan Truyền",
      icon: "⛓️",
      portable: false,
      species: "venom",
      sourceGene: "gene_poison",
      maxLevel: 3,
      desc: (lv) => `Khi mục tiêu trúng độc nảy sát thương, nọc độc truyền sang tối đa ${lv} kẻ địch trong 6m.`,
    },
    thorn_hide: {
      id: "thorn_hide",
      name: "Da Gai Phản Chấn",
      icon: "🌵",
      portable: false,
      species: "armor",
      sourceGene: "gene_carapace",
      maxLevel: 3,
      desc: (lv) => `Phản lại ${lv * 10}% sát thương cận chiến hoặc húc lướt nhận vào cho kẻ tấn công.`,
    },
    horn_crystal: {
      id: "horn_crystal",
      name: "Xung Lực Sừng Thạch",
      icon: "💎",
      portable: false,
      species: "armor",
      sourceGene: "gene_predator",
      maxLevel: 3,
      desc: (lv) => `Các kỹ năng Lướt / Nhảy tăng +${lv * 15}% sát thương và +${(lv * 1.2).toFixed(1)}m tầm xa.`,
    },
    cellular_regen: {
      id: "cellular_regen",
      name: "Tái Tạo Tế Bào",
      icon: "🌿",
      portable: true,
      species: null,
      sourceGene: "gene_biolum",
      maxLevel: 3,
      desc: (lv) => `Tự hồi ${(lv * 1.6).toFixed(1)}% HP tối đa mỗi giây khi không nhận sát thương trong 4s.`,
    },
    pyro_core: {
      id: "pyro_core",
      name: "Lõi Nhiệt Nham",
      icon: "🔥",
      portable: false,
      species: "elemental",
      sourceGene: "gene_magma",
      maxLevel: 3,
      desc: (lv) => `Tăng +${lv * 32}% sát thương Thiêu Đốt & Kỹ năng Lửa, mở rộng vùng lửa +${lv * 14}%.`,
    },
    cryo_ward: {
      id: "cryo_ward",
      name: "Giáp Tinh Thể Băng",
      icon: "❄️",
      portable: false,
      species: "elemental",
      sourceGene: "gene_frost",
      maxLevel: 3,
      desc: (lv) => `Tự kết tinh Lá Chắn bằng ${lv * 9}% HP tối đa sau 12s an toàn và tăng +${lv * 20}% sát thương kỹ năng Băng.`,
    },
    storm_synapse: {
      id: "storm_synapse",
      name: "Mạch Dẫn Lôi Quang",
      icon: "🌩️",
      portable: false,
      species: "elemental",
      sourceGene: "gene_storm",
      maxLevel: 3,
      desc: (lv) => `Giảm ${lv * 8}% thời gian hồi chiêu mọi kỹ năng và tăng +${lv * 6}% tốc độ di chuyển.`,
    },
  };

  /**
   * 10 Loài Sinh Vật & Phi Sinh Vật trên Bản Đồ 3D
   * - Các loài `isElemental: true` chỉ bắt đầu xuất hiện khi `ThreatTier >= minThreatTier`!
   */
  const AI_SPECIES_TEMPLATES = [
    {
      speciesId: "herb_grazer",
      rigSpeciesId: "proto",
      name: "Mầm Thảo Hiền Lành",
      diet: "herbivore",
      biomePref: "lush_meadow",
      enabled: true,
      isElemental: false,
      minThreatTier: 1,
      baseScale: 0.84,
      baseHp: 82,
      baseAtk: 9,
      speed: 5.2,
      epDrop: 44,
      geneDrop: "gene_biolum",
      variants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Quang Hợp",
        Wings: "Không Cánh",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
      tint: "none",
    },
    {
      speciesId: "mire_spore",
      rigSpeciesId: "proto",
      name: "Bào Trùng Đầm Lầy",
      diet: "herbivore",
      biomePref: "toxic_marsh",
      enabled: true,
      isElemental: false,
      minThreatTier: 1,
      baseScale: 0.80,
      baseHp: 85,
      baseAtk: 10,
      speed: 5.5,
      epDrop: 40,
      geneDrop: "gene_poison",
      variants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Độc Quang",
        Wings: "Không Cánh",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
      tint: "hue-rotate(25deg)",
    },
    {
      speciesId: "crystal_mite",
      rigSpeciesId: "proto",
      name: "Bọ Thạch Tinh",
      diet: "omnivore",
      biomePref: "windswept_crags",
      enabled: true,
      isElemental: false,
      minThreatTier: 1,
      baseScale: 0.82,
      baseHp: 112,
      baseAtk: 13,
      speed: 5.0,
      epDrop: 48,
      geneDrop: "gene_carapace",
      variants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Giáp Gai",
        Wings: "Cánh Dơi Đột Biến",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
      tint: "none",
    },
    {
      speciesId: "armored_beetle",
      rigSpeciesId: "proto",
      name: "Giáp Thú Sừng Đá",
      diet: "omnivore",
      biomePref: "windswept_crags",
      enabled: true,
      isElemental: false,
      minThreatTier: 1,
      baseScale: 1.06,
      baseHp: 155,
      baseAtk: 17,
      speed: 4.9,
      epDrop: 66,
      geneDrop: "gene_carapace",
      specialSkillId: "enemy_armor_charge",
      variants: {
        Head: "Đầu Sừng Thiết Giáp",
        Body: "Thân Giáp Gai",
        Wings: "Không Cánh",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
      tint: "none",
    },
    {
      speciesId: "venom_stalker",
      rigSpeciesId: "proto",
      name: "Bọ Cạp Độc Đầm Lầy",
      diet: "carnivore",
      biomePref: "toxic_marsh",
      enabled: true,
      isElemental: false,
      minThreatTier: 1,
      baseScale: 1.02,
      baseHp: 125,
      baseAtk: 16,
      poisonAtk: 3.5,
      speed: 5.8,
      epDrop: 72,
      geneDrop: "gene_poison",
      specialSkillId: "enemy_venom_spit",
      variants: {
        Head: "Đầu Nanh Độc",
        Body: "Thân Độc Quang",
        Wings: "Không Cánh",
        Tail: "Đuôi Nọc Bọ Cạp",
        Weapon: "Không Vũ Khí",
      },
      tint: "none",
    },
    {
      speciesId: "skywing_hunter",
      rigSpeciesId: "proto",
      name: "Chuồn Vũ Quang",
      diet: "omnivore",
      biomePref: "lush_meadow",
      enabled: true,
      isElemental: false,
      minThreatTier: 1,
      baseScale: 0.96,
      baseHp: 105,
      baseAtk: 15,
      isFlier: true,
      speed: 7.0,
      epDrop: 64,
      geneDrop: "gene_flight",
      variants: {
        Head: "Đầu Mầm Sinh",
        Body: "Thân Mầm Quang Hợp",
        Wings: "Cánh Chuồn Quang Học",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
      tint: "none",
    },
    {
      speciesId: "horn_predator",
      rigSpeciesId: "proto",
      name: "Thú Sừng Săn Mồi",
      diet: "apex",
      biomePref: "windswept_crags",
      enabled: true,
      isElemental: false,
      minThreatTier: 1,
      baseScale: 1.22,
      baseHp: 210,
      baseAtk: 23,
      speed: 5.7,
      epDrop: 108,
      geneDrop: "gene_predator",
      specialSkillId: "enemy_armor_charge",
      variants: {
        Head: "Đầu Sừng Thiết Giáp",
        Body: "Thân Độc Quang",
        Wings: "Không Cánh",
        Tail: "Đuôi Nọc Bọ Cạp",
        Weapon: "Không Vũ Khí",
      },
      tint: "hue-rotate(-18deg) saturate(1.15)",
    },

    // --- LOÀI PHI SINH VẬT / NGUYÊN TỐ (THỨC TỈNH KHI PLAYER ĐỦ MẠNH) ---
    {
      speciesId: "magma_frog",
      rigSpeciesId: "proto",
      name: "Ếch Dung Nham (Phi Sinh Vật)",
      diet: "carnivore",
      biomePref: "toxic_marsh",
      enabled: true,
      isElemental: true,
      minThreatTier: B.FAUNA.elementalUnlockTiers.magma_frog, // Bậc 2+
      baseScale: 1.12,
      baseHp: 185,
      baseAtk: 21,
      burnAtk: 4.0,
      speed: 5.6,
      epDrop: 96,
      geneDrop: "gene_magma",
      specialSkillId: "enemy_fire_breath",
      secondarySkillId: "enemy_lava_leap",
      variants: {
        Head: "Đầu Ếch Dung Nham",
        Body: "Thân Lõi Dung Nham",
        Wings: "Không Cánh",
        Tail: "Đuôi Lõi Nhiệt Nham",
        Weapon: "Không Vũ Khí",
      },
      tint: "none",
    },
    {
      speciesId: "frost_golem",
      rigSpeciesId: "proto",
      name: "Golem Băng Tinh (Phi Sinh Vật)",
      diet: "apex",
      biomePref: "windswept_crags",
      enabled: true,
      isElemental: true,
      minThreatTier: B.FAUNA.elementalUnlockTiers.frost_golem, // Bậc 3+
      baseScale: 1.26,
      baseHp: 255,
      baseAtk: 24,
      speed: 4.8,
      epDrop: 125,
      geneDrop: "gene_frost",
      specialSkillId: "enemy_frost_shards",
      variants: {
        Head: "Đầu Golem Băng Tinh",
        Body: "Thân Golem Băng Tinh",
        Wings: "Không Cánh",
        Tail: "Không Đuôi",
        Weapon: "Không Vũ Khí",
      },
      tint: "none",
    },
    {
      speciesId: "storm_construct",
      rigSpeciesId: "proto",
      name: "Thực Thể Lôi Quang (Phi Sinh Vật)",
      diet: "apex",
      biomePref: "windswept_crags",
      enabled: true,
      isElemental: true,
      minThreatTier: B.FAUNA.elementalUnlockTiers.storm_construct, // Bậc 4+
      baseScale: 1.15,
      baseHp: 225,
      baseAtk: 26,
      isFlier: true,
      speed: 7.4,
      epDrop: 140,
      geneDrop: "gene_storm",
      specialSkillId: "enemy_storm_blink",
      variants: {
        Head: "Đầu Golem Băng Tinh",
        Body: "Thân Lõi Dung Nham",
        Wings: "Cánh Lôi Quang",
        Tail: "Đuôi Tụ Điện Lôi Quang",
        Weapon: "Không Vũ Khí",
      },
      tint: "hue-rotate(165deg) saturate(1.25)",
    },
  ];

  class EvolutionGeneManager {
    constructor() {
      this.STORAGE_KEY = B.SAVE_KEY_V3 || B.SAVE_KEY_V2;
      this.LEGACY_KEY_V2 = B.SAVE_KEY_V2;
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

      this.samples = {
        gene_poison: 0,
        gene_carapace: 0,
        gene_predator: 0,
        gene_biolum: 0,
        gene_flight: 0,
        gene_magma: 0,
        gene_frost: 0,
        gene_storm: 0,
      };

      this.inheritedMutations = {};
      this.lastRegressionLostEP = 0;
      this.lastTransitionType = "initial";
      this.lastTransitionReason = "Khởi đầu dòng lai Nguyên Thuỷ (Thế hệ #1): Hoàn thành nhiệm vụ để thu Mẫu Phôi rồi chọn cấy bộ phận tại Tổ Nhà khi Sinh Sản.";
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

    getPassiveBonuses() {
      const lv = (id) => this.getMutationLevel(id);
      const resistLv = lv("resist_toxin");
      const shellLv = lv("hard_shell");
      const bloodLv = lv("blood_drain");
      const metabLv = lv("fast_metabolism");
      const potentLv = lv("potent_venom");
      const chainLv = lv("venom_chain");
      const thornLv = lv("thorn_hide");
      const crystalLv = lv("horn_crystal");
      const regenLv = lv("cellular_regen");
      const pyroLv = lv("pyro_core");
      const cryoLv = lv("cryo_ward");
      const stormLv = lv("storm_synapse");

      const activePassives = [];
      for (const [mid, level] of Object.entries(this.inheritedMutations)) {
        if (!level || level <= 0) continue;
        const mDef = MUTATION_CATALOG[mid];
        if (!mDef) continue;
        activePassives.push({
          id: mid,
          level,
          icon: mDef.icon,
          name: `${mDef.name} Cấp ${level}`,
          portable: mDef.portable,
          detail: mDef.desc(level),
        });
      }

      return {
        poisonResistPct: resistLv * 12,
        fireResistPct: resistLv * 12,
        physDamageReductionPct: shellLv * 11,
        bonusHp: shellLv * 30,
        lifestealPct: bloodLv * 10,
        bonusAtk: bloodLv * 6,
        staminaRegenMultiplier: 1 + metabLv * 0.18,
        hungerDrainMultiplier: Math.max(0.42, 1 - metabLv * 0.12),
        poisonDamageMultiplier: 1 + potentLv * 0.35,
        poisonZoneRadiusMultiplier: 1 + potentLv * 0.15,
        venomChainTargets: chainLv,
        thornReflectPct: thornLv * 10,
        hornCrystalLv: crystalLv,
        outOfCombatRegenPctPerSec: regenLv * 1.6,
        fireDamageMultiplier: 1 + pyroLv * 0.32,
        fireZoneRadiusMultiplier: 1 + pyroLv * 0.14,
        autoCryoShieldPct: cryoLv * 9,
        frostDamageMultiplier: 1 + cryoLv * 0.20,
        cooldownReductionPct: stormLv * 8,
        moveSpeedBonusPct: stormLv * 6,
        activePassives,
      };
    }

    getEffectiveSkillParams(skillId) {
      const base = B.SKILLS[skillId];
      if (!base) return null;
      const copy = { ...base };
      const passives = this.getPassiveBonuses();

      if (passives.cooldownReductionPct > 0 && copy.cooldown > 0) {
        copy.cooldown = Number((copy.cooldown * (1 - passives.cooldownReductionPct / 100)).toFixed(2));
      }

      if (copy.addPoisonStacks || copy.zoneType === "poison") {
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

      if (copy.addBurnStacks || copy.zoneType === "fire") {
        copy.atkMult = Number(((copy.atkMult || 1) * (1 + (passives.fireDamageMultiplier - 1) * 0.5)).toFixed(3));
        if (copy.burnDmgPerSec) {
          copy.burnDmgPerSec = Number((copy.burnDmgPerSec * passives.fireDamageMultiplier).toFixed(2));
        }
        if (copy.zoneTickDamage) {
          copy.zoneTickDamage = Number((copy.zoneTickDamage * passives.fireDamageMultiplier).toFixed(2));
        }
        if (copy.zoneRadius) {
          copy.zoneRadius = Number((copy.zoneRadius * passives.fireZoneRadiusMultiplier).toFixed(2));
        }
      }

      if (copy.addFrostStacks && passives.frostDamageMultiplier > 1) {
        copy.atkMult = Number(((copy.atkMult || 1) * passives.frostDamageMultiplier).toFixed(3));
      }

      if ((copy.shape === "dash_capsule" || copy.shape === "leap_slam") && passives.hornCrystalLv > 0) {
        const lv = passives.hornCrystalLv;
        copy.atkMult = Number(((copy.atkMult || 1) * (1 + 0.15 * lv)).toFixed(3));
        if (copy.dashDistance) {
          copy.dashDistance = Number((copy.dashDistance + 1.2 * lv).toFixed(2));
          copy.dashSpeed = Number((copy.dashDistance / copy.dashDuration).toFixed(2));
        }
        if (copy.maxRange) {
          copy.maxRange = Number((copy.maxRange + 1.2 * lv).toFixed(2));
        }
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
      const lifeGrowth = (1 - Math.exp(-this.currentLifeEP / 240)) * 0.72;
      const bodyScale = Math.min(
        this.MAX_BODY_SCALE,
        Number((this.MIN_NEWBORN_SCALE + ancestorSizeOffset + lifeGrowth).toFixed(3))
      );

      let stageLabel = "Ấu Trùng Sơ Sinh";
      if (stage >= 2 && stage < 4) stageLabel = "Cá Thể Trưởng Thành";
      else if (stage >= 4 && stage < 7) stageLabel = "Thể Tiến Hoá Cao Cấp";
      else if (stage >= 7 && stage < 10) stageLabel = "Đỉnh Tiến Hoá Cổ Đại";
      else if (stage >= 10) stageLabel = "Thực Thể Siêu Tiến Hoá";

      const ancestorBonusMult = 1 + (1 - Math.exp(-this.inheritedEP / 800)) * 0.55;
      const passives = this.getPassiveBonuses();

      const maxHp = Math.round(
        (sp.baseStats.baseHp + (stage - 1) * 24) * ancestorBonusMult + passives.bonusHp
      );
      const baseAtk = Math.round(
        (sp.baseStats.baseAtk + (stage - 1) * 3.8) * ancestorBonusMult + passives.bonusAtk
      );
      const maxStamina = Math.round(sp.baseStats.maxStamina + (stage - 1) * 10);
      const baseSpeed = Number((sp.baseStats.baseSpeed * (1 + passives.moveSpeedBonusPct / 100)).toFixed(2));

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
        baseSpeed,
        ancestorBonusPct: Math.round((ancestorBonusMult - 1) * 100),
      };
    }

    getPlayerGroupBlockVariants() {
      const sp = this.getCurrentSpecies();
      return { ...sp.fallbackVariants };
    }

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
      if (!hungerOk) missing.push(`No ${Math.floor(player.hunger)}/${req.minHunger}%`);
      if (!nestOk) missing.push(`Cách Tổ Nhà ${Number.isFinite(minNestDist) ? Math.ceil(minNestDist) + "m (>6m)" : "xa"}`);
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

    triggerDeathTransition(newSeedOptional) {
      const totalBefore = this.getTotalEP();
      const lost20Pct = Math.round(totalBefore * B.DEATH.epLossRatio);
      const retained80Pct = totalBefore - lost20Pct;
      const lostSamplesCount = this.getTotalCurrentSamples();
      const keptMutCount = Object.keys(this.inheritedMutations).length;

      this.generationHistory.unshift({
        generation: this.generation,
        seed: this.currentSeed,
        outcome: `Tử vong (-20% EP, giữ nguyên bộ phận đã cấy & điểm gen)`,
        epBefore: totalBefore,
        epInherited: retained80Pct,
        epLost: lost20Pct,
        chosenMutation: `Giữ ${keptMutCount} nhánh gen`,
        droppedMutations: [],
      });
      if (this.generationHistory.length > 15) this.generationHistory.pop();

      this.generation += 1;
      this.inheritedEP = retained80Pct;
      this.currentLifeEP = 0;
      for (const k of Object.keys(this.samples)) this.samples[k] = 0;
      this.antiFarmTracker = {};
      this.lastRegressionLostEP = lost20Pct;
      this.lastTransitionType = "death";
      this.lastTransitionReason = `Tử vong ở Thế hệ #${this.generation - 1}: Mất 20% EP (-${lost20Pct} EP); kế thừa 80% EP (${retained80Pct} EP), giữ toàn bộ Điểm Gen, nhánh gen và bộ phận đã cấy.`;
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
          version: 3,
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
        console.warn("Không thể lưu tiến trình vào localStorage:", err);
        return false;
      }
    }

    loadFromStorage() {
      try {
        let raw = localStorage.getItem(this.STORAGE_KEY);
        if (!raw && this.LEGACY_KEY_V2) {
          raw = localStorage.getItem(this.LEGACY_KEY_V2);
        }
        const rawV1 = localStorage.getItem(this.LEGACY_KEY_V1);

        if (!raw) {
          if (rawV1) {
            this.v1SkippedNotice = true;
            localStorage.removeItem(this.LEGACY_KEY_V1);
          }
          return false;
        }

        const data = JSON.parse(raw);
        if (!data || (data.version !== 3 && data.version !== 2)) return false;

        this.generation = Number(data.generation) || 1;
        this.currentSeed = data.currentSeed || this.generateNewSeed(this.generation);
        this.speciesId = "proto";
        this.inheritedEP = Number(data.inheritedEP) || 0;
        this.currentLifeEP = Number(data.currentLifeEP) || 0;

        for (const k of Object.keys(this.samples)) {
          this.samples[k] = Math.max(0, Number(data.samples?.[k]) || 0);
        }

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
        this.lastTransitionReason = data.lastTransitionReason || "Đã khôi phục dòng lai";
        this.generationHistory = Array.isArray(data.generationHistory) ? data.generationHistory : [];
        return true;
      } catch (err) {
        console.warn("Lỗi đọc localStorage:", err);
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
