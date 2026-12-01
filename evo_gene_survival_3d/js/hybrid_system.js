/* The player remains one hybrid lineage. Species are gene donors and world inhabitants. */
(function () {
  const B = window.BALANCE_CONFIG;
  const parts = {
    beetle_shell: { name: 'Mai bọ cứng', source: 'armored_beetle', group: 'Body', variant: 'Thân Giáp Gai', skills: ['armor_dash', 'armor_stomp', 'hybrid_roar'], icon: '🛡️' },
    beetle_horn: { name: 'Sừng đá', source: 'horn_predator', group: 'Head', variant: 'Đầu Sừng Thiết Giáp', skills: ['armor_throw'], icon: '🦏' },
    scorpion_head: { name: 'Đầu nọc', source: 'venom_stalker', group: 'Head', variant: 'Đầu Nanh Độc', skills: ['venom_spit'], icon: '☣️' },
    scorpion_body: { name: 'Tuyến độc', source: 'venom_stalker', group: 'Body', variant: 'Thân Độc Quang', skills: ['venom_sweep', 'venom_trap', 'hybrid_spore_pulse'], icon: '🦂' },
    sky_wings: { name: 'Cánh chuồn', source: 'skywing_hunter', group: 'Wings', variant: 'Cánh Chuồn Quang Học', skills: ['hybrid_flight', 'hybrid_dive'], icon: '🦋' },
    bat_wings: { name: 'Cánh màng', source: 'skywing_hunter', group: 'Wings', variant: 'Cánh Dơi Đột Biến', skills: ['hybrid_flight'], icon: '🦇' },
    grazer_glands: { name: 'Tuyến hồi phục', source: 'herb_grazer', group: 'Body', variant: 'Thân Mầm Sinh', skills: ['hybrid_recover', 'hybrid_sprint'], icon: '🌿' },
  };
  const baseVariants = { Head: 'Đầu Mầm Sinh', Body: 'Thân Mầm Sinh', Wings: 'Không Cánh', Weapon: 'Không Vũ Khí' };
  Object.assign(B.SKILLS, {
    hybrid_flight: { id: 'hybrid_flight', name: 'Bay', icon: '🦋', shape: 'flight', windup: 0, cooldown: 1, staminaCost: 0, desc: 'Mở cánh và bay; cần 8 thể lực để cất cánh và tiêu hao thể lực theo thời gian.' },
    hybrid_dive: { id: 'hybrid_dive', name: 'Lao cánh', icon: '🌪️', shape: 'dash_capsule', dashDistance: 10, dashDuration: 0.35, dashSpeed: 28.6, dashRadius: 2, windup: 0.2, cooldown: 7, staminaCost: 18, atkMult: 1.6, anim: 'Attack', desc: 'Lao về phía trước gây sát thương.' },
    hybrid_recover: { id: 'hybrid_recover', name: 'Tái sinh', icon: '🌿', shape: 'heal', windup: 0, cooldown: 12, staminaCost: 18, desc: 'Hồi 25% sinh lực tối đa.' },
    hybrid_roar: { id: 'hybrid_roar', name: 'Gầm đẩy lùi', icon: '🛡️', shape: 'circle', radius: 5, windup: .3, cooldown: 9, staminaCost: 16, atkMult: .7, knockbackDist: 3, anim: 'Attack', desc: 'Đẩy lùi sinh vật trong bán kính 5m.' },
    hybrid_spore_pulse: { id: 'hybrid_spore_pulse', name: 'Bào tử bùng nổ', icon: '☣️', shape: 'circle', radius: 5, windup: .35, cooldown: 8, staminaCost: 18, atkMult: .8, addPoisonStacks: 1, poisonDmgPerSec: 3, poisonDuration: 3, poisonMaxStacks: 3, anim: 'Poison', desc: 'Gây độc cho các mục tiêu xung quanh.' },
    hybrid_sprint: { id: 'hybrid_sprint', name: 'Lao nhanh', icon: '🐾', shape: 'dash_capsule', dashDistance: 9, dashDuration: .35, dashSpeed: 25.7, dashRadius: 1.4, windup: .1, cooldown: 5, staminaCost: 12, atkMult: 1.1, anim: 'Attack', desc: 'Lao tới trước và húc mục tiêu.' },
  });
  // Older rigs contain a Weapon group of biological weapons and held-looking blades.
  // An empty variant hides its blocks for every direction, without changing studio data/IDs.
  for (const template of window.AI_SPECIES_TEMPLATES) {
    template.rigSpeciesId = 'proto';
    template.variants = { ...baseVariants, ...template.variants, Weapon: 'Không Vũ Khí' };
  }
  window.AI_SPECIES_TEMPLATES.find(t => t.speciesId === 'skywing_hunter').enabled = true;
  window.AI_SPECIES_TEMPLATES.push(
    { speciesId: 'mire_spore', rigSpeciesId: 'proto', name: 'Bào trùng đầm lầy', diet: 'herbivore', biomePref: 'toxic_marsh', enabled: true, baseScale: .8, baseHp: 78, baseAtk: 8, speed: 5.8, epDrop: 36, geneDrop: 'gene_poison', variants: { ...baseVariants, Body: 'Thân Độc Quang' }, tint: 'hue-rotate(40deg)' },
    { speciesId: 'crystal_mite', rigSpeciesId: 'proto', name: 'Bọ thạch tinh', diet: 'omnivore', biomePref: 'windswept_crags', enabled: true, baseScale: .76, baseHp: 100, baseAtk: 11, speed: 5.0, epDrop: 42, geneDrop: 'gene_carapace', variants: { ...baseVariants, Body: 'Thân Giáp Gai', Head: 'Đầu Mầm Sinh' }, tint: 'hue-rotate(100deg)' }
  );
  window.GENE_SOURCES.gene_flight.enabled = true;
  window.GENE_SOURCES.gene_flight.name = 'Mẫu gen cánh';

  const manager = window.EvolutionGeneManager.prototype;
  const reset = manager.resetToFreshLineage;
  manager.resetToFreshLineage = function (seed) {
    reset.call(this, seed);
    this.speciesId = 'proto';
    this.reproductionCount = 0;
    this.genePoints = 0;
    this.unlockedParts = [];
    this.equippedParts = { Head: null, Body: null, Wings: null };
    this.equippedSkills = [null, null, null];
    this.basicEffect = 'none';
    this.savedSpecies = [];
    this.missionState = null;
  };
  const originalSave = manager.saveToStorage;
  manager.saveToStorage = function () {
    if (!originalSave.call(this)) return false;
    try {
      const data = JSON.parse(localStorage.getItem(this.STORAGE_KEY));
      data.hybrid = {
        reproductionCount: this.reproductionCount, genePoints: this.genePoints,
        unlockedParts: this.unlockedParts, equippedParts: this.equippedParts,
        equippedSkills: this.equippedSkills, basicEffect: this.basicEffect,
        savedSpecies: this.savedSpecies.slice(0, 3), missionState: this.missionState,
        flightSamples: this.samples.gene_flight || 0,
      };
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (e) { console.warn('Lưu cá thể lai thất bại', e); return false; }
  };
  const originalLoad = manager.loadFromStorage;
  manager.loadFromStorage = function () {
    const ok = originalLoad.call(this);
    if (!ok) return false;
    let h = {};
    try { h = JSON.parse(localStorage.getItem(this.STORAGE_KEY)).hybrid || {}; } catch (e) { /* older save */ }
    this.speciesId = 'proto';
    this.reproductionCount = Math.max(0, Math.floor(Number(h.reproductionCount) || 0));
    this.genePoints = Math.max(0, Math.floor(Number(h.genePoints) || 0));
    this.unlockedParts = Array.isArray(h.unlockedParts) ? h.unlockedParts.filter(id => parts[id]) : [];
    this.equippedParts = { Head: null, Body: null, Wings: null };
    for (const [group, id] of Object.entries(h.equippedParts || {})) {
      if (parts[id]?.group === group && this.unlockedParts.includes(id)) this.equippedParts[group] = id;
    }
    this.equippedSkills = Array.from({ length: 3 }, (_, i) => h.equippedSkills?.[i] || null);
    this.equippedSkills = this.equippedSkills.map(id => this.getAvailableSkillIds().includes(id) ? id : null);
    this.samples.gene_flight = Math.max(0, Number(h.flightSamples) || 0);
    this.basicEffect = h.basicEffect === 'poison' && this.unlockedParts.includes('scorpion_head') ? 'poison' : 'none';
    this.savedSpecies = Array.isArray(h.savedSpecies) ? h.savedSpecies.slice(0, 3).filter(s => s && typeof s === 'object').map(s => ({ ...s, name: String(s.name || 'Cá thể lai').slice(0, 40), skills: Array.isArray(s.skills) ? s.skills.slice(0, 3).filter(id => B.SKILLS[id]) : [], variants: { ...baseVariants, ...(s.variants || {}), Weapon: 'Không Vũ Khí' } })) : [];
    this.missionState = h.missionState || null;
    return true;
  };
  manager.getCurrentSpecies = function () { return { ...window.SPECIES_CATALOG.proto, name: 'Dòng lai tiến hoá', icon: '🧬', activeSkillIds: this.equippedSkills }; };
  manager.getAvailableSkillIds = function () { return [...new Set((this.unlockedParts || []).flatMap(id => parts[id]?.skills || []))]; };
  manager.getPlayerGroupBlockVariants = function () {
    const v = { ...baseVariants };
    for (const [g, id] of Object.entries(this.equippedParts || {})) if (parts[id]?.group === g) v[g] = parts[id].variant;
    return v;
  };
  manager.unlockPart = function (id) {
    if (!parts[id] || this.unlockedParts.includes(id)) return false;
    this.unlockedParts.push(id);
    // For a new player, put newly unlocked skills into empty action slots.
    for (const skill of parts[id].skills) {
      const idx = this.equippedSkills.indexOf(null);
      if (idx >= 0 && !this.equippedSkills.includes(skill)) this.equippedSkills[idx] = skill;
    }
    if (!this.equippedParts[parts[id].group]) this.equippedParts[parts[id].group] = id;
    this.saveToStorage();
    return true;
  };
  manager.equipPart = function (id) {
    if (!this.unlockedParts.includes(id) || !parts[id]) return false;
    this.equippedParts[parts[id].group] = id;
    this.saveToStorage(); return true;
  };
  manager.equipSkill = function (idx, skillId) {
    if (!Number.isInteger(idx) || idx < 0 || idx > 2 || (skillId && !this.getAvailableSkillIds().includes(skillId))) return false;
    if (skillId) this.equippedSkills = this.equippedSkills.map((s, i) => i !== idx && s === skillId ? null : s);
    this.equippedSkills[idx] = skillId || null;
    this.saveToStorage(); return true;
  };
  const originalPassive = manager.getPassiveBonuses;
  manager.getPassiveBonuses = function () {
    const p = originalPassive.call(this);
    // A hybrid inherits every unlocked branch, regardless of donor species.
    const lv = id => this.getMutationLevel(id);
    p.poisonDamageMultiplier = 1 + lv('potent_venom') * .35;
    p.poisonZoneRadiusMultiplier = 1 + lv('potent_venom') * .15;
    p.venomChainTargets = lv('venom_chain');
    p.thornReflectPct = lv('thorn_hide') * 8;
    p.hornCrystalLv = lv('horn_crystal');
    p.activePassives = Object.entries(this.inheritedMutations).filter(([id, level]) => level > 0 && window.MUTATION_CATALOG[id]).map(([id, level]) => ({ id, level, icon: window.MUTATION_CATALOG[id].icon, name: `${window.MUTATION_CATALOG[id].name} Cấp ${level}`, detail: window.MUTATION_CATALOG[id].desc(level) }));
    return p;
  };
  manager.upgradeGene = function (id) {
    const m = window.MUTATION_CATALOG[id];
    const level = this.getMutationLevel(id);
    const cost = 2 + level * 2;
    if (!m || level >= m.maxLevel || this.genePoints < cost || !this.unlockedParts.some(part => parts[part]?.source === ({ gene_poison: 'venom_stalker', gene_carapace: 'armored_beetle', gene_predator: 'horn_predator', gene_biolum: 'herb_grazer' }[m.sourceGene]))) return false;
    this.genePoints -= cost;
    this.inheritedMutations[id] = level + 1;
    this.saveToStorage(); return true;
  };
  const originalEffective = manager.getEffectiveSkillParams;
  manager.getEffectiveSkillParams = function (id) {
    const sk = originalEffective.call(this, id);
    if (!sk) return null;
    if (id === 'proto_basic' && this.basicEffect === 'poison') {
      sk.name = 'Vuốt nhiễm độc'; sk.addPoisonStacks = 1; sk.poisonDmgPerSec = 2.5 * this.getPassiveBonuses().poisonDamageMultiplier;
      sk.poisonDuration = 3; sk.poisonMaxStacks = 3; sk.desc = 'Đánh bằng vuốt, gây 1 tầng độc.';
    }
    return sk;
  };
  const originalGrowth = manager.getGrowthMetrics;
  manager.getGrowthMetrics = function () {
    const m = originalGrowth.call(this);
    const bonus = 1 + Math.min(.5, (this.reproductionCount || 0) * .035);
    m.maxHp = Math.round(m.maxHp * bonus);
    m.baseAtk = Math.round(m.baseAtk * bonus);
    m.reproductionBonusPct = Math.round((bonus - 1) * 100);
    return m;
  };
  const originalReproCheck = manager.evaluateReproductionState;
  manager.evaluateReproductionState = function (player, nests, time) {
    const own = (nests || []).filter(n => n.isHome);
    const state = originalReproCheck.call(this, player, own, time);
    if (!own.length) state.missingText = 'Không có tổ của dòng giống chính';
    return { ...state, canReproduce: state.canReproduce && own.length > 0 };
  };
  manager.breedHybrid = function () {
    const current = this.getTotalEP();
    const skills = this.equippedSkills.filter(Boolean);
    let archived = false;
    if (skills.length >= 2) {
      const variants = this.getPlayerGroupBlockVariants();
      const signature = JSON.stringify({ variants, skills: skills.slice().sort(), basicEffect: this.basicEffect });
      const species = { id: `hybrid_${this.generation}`, name: `Dòng lai đời ${this.generation}`, signature, variants, skills: skills.slice(), basicEffect: this.basicEffect, bossLevel: Math.max(1, this.reproductionCount + 1) };
      this.savedSpecies = [species, ...this.savedSpecies.filter(s => s.signature !== signature)].slice(0, 3);
      archived = true;
    }
    this.generationHistory.unshift({ generation: this.generation, seed: this.currentSeed, outcome: archived ? 'Sinh sản; lưu giống lai' : 'Sinh sản; chưa đủ 2 kỹ năng chủ động để lưu loài', epBefore: current, epInherited: 0, epLost: current, chosenMutation: 'Giữ tất cả gen', droppedMutations: [] });
    this.generationHistory = this.generationHistory.slice(0, 15);
    this.reproductionCount++;
    this.generation++;
    this.inheritedEP = 0; this.currentLifeEP = 0;
    this.samples = { gene_poison: 0, gene_carapace: 0, gene_predator: 0, gene_biolum: 0, gene_flight: 0 };
    this.antiFarmTracker = {};
    this.currentSeed = this.generateNewSeed(this.generation);
    this.missionState = null;
    this.lastRegressionLostEP = 0;
    this.lastTransitionType = 'reproduce';
    this.lastTransitionReason = `Sinh sản đời ${this.generation}: tiến hoá về 0, +${this.getGrowthMetrics().reproductionBonusPct}% HP và ATK nhờ ${this.reproductionCount} lần sinh sản; giữ gen và bộ phận.`;
    this.saveToStorage();
    return { generation: this.generation, newSeed: this.currentSeed, archived, newBonus: this.getGrowthMetrics().reproductionBonusPct };
  };
  const originalDeath = manager.triggerDeathTransition;
  manager.triggerDeathTransition = function (seed) {
    const result = originalDeath.call(this, seed);
    this.missionState = null;
    this.saveToStorage();
    return result;
  };

  // Three concurrent contracts. Every five minutes expired jobs are discarded;
  // rare contracts can occupy a slot across refreshes until their own deadline.
  class HybridMissions {
    constructor(evo) {
      this.evo = evo;
      const old = evo.missionState;
      this.board = old && old.seed === evo.currentSeed && Array.isArray(old.board) ? old.board.slice(0, 3) : [];
      this.nextRefreshAt = old?.seed === evo.currentSeed ? Number(old.nextRefreshAt) || 0 : 0;
      this.rotation = old?.seed === evo.currentSeed ? Number(old.rotation) || 0 : 0;
      this.tick(Date.now());
    }
    pick(index) {
      const pool = [
        { kind: 'kill', target: 'armored_beetle', name: 'Săn bọ cứng', targetCount: 2, part: 'beetle_shell', rarity: 'thường', gp: 2 },
        { kind: 'kill', target: 'venom_stalker', name: 'Săn bọ cạp độc', targetCount: 2, part: 'scorpion_head', rarity: 'thường', gp: 2 },
        { kind: 'kill', target: 'herb_grazer', name: 'Săn mầm thảo', targetCount: 3, part: 'grazer_glands', rarity: 'thường', gp: 2 },
        { kind: 'kill', target: 'horn_predator', name: 'Chinh phục thú sừng', targetCount: 2, part: 'beetle_horn', rarity: 'hiếm', gp: 4 },
        { kind: 'kill', target: 'skywing_hunter', name: 'Thu cánh chuồn vũ', targetCount: 2, part: 'sky_wings', rarity: 'hiếm', gp: 4 },
        { kind: 'kill', target: 'mire_spore', name: 'Thu tuyến độc', targetCount: 2, part: 'scorpion_body', rarity: 'thường', gp: 2 },
        { kind: 'kill', target: 'crystal_mite', name: 'Thu cánh màng cổ', targetCount: 3, part: 'bat_wings', rarity: 'hiếm', gp: 4 },
        { kind: 'boss', target: 'boss', name: 'Đánh bại thủ lĩnh tổ', targetCount: 1, part: 'beetle_horn', rarity: 'sử thi', gp: 7 },
        { kind: 'harvest', target: 'food', name: 'Thu lượm thức ăn', targetCount: 5, part: 'grazer_glands', rarity: 'thường', gp: 2 },
      ];
      let h = 2166136261;
      for (const ch of `${this.evo.currentSeed}:${this.rotation}:${index}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
      return { ...pool[(h >>> 0) % pool.length], id: `${this.rotation}_${index}`, progress: 0, done: false };
    }
    tick(now) {
      if (now < this.nextRefreshAt) return false;
      const next = this.nextRefreshAt || now;
      const elapsed = Math.floor(Math.max(0, now - next) / 300000) + 1;
      this.rotation += elapsed;
      this.nextRefreshAt = (this.nextRefreshAt || now) + elapsed * 300000;
      const durations = { 'thường': 300000, 'hiếm': 600000, 'sử thi': 900000 };
      this.board = this.board.filter(q => !q.done && now < q.expiresAt);
      for (let i = this.board.length; i < 3; i++) {
        const choice = this.pick(i);
        if (this.board.some(q => q.kind === choice.kind && q.target === choice.target)) {
          const alternatives = ['armored_beetle', 'venom_stalker', 'herb_grazer'];
          const target = alternatives.find(t => !this.board.some(q => q.target === t));
          if (target) Object.assign(choice, this.pick(i + 12 + alternatives.indexOf(target)));
        }
        choice.expiresAt = now + durations[choice.rarity];
        this.board.push(choice);
      }
      this.persist(); return true;
    }
    persist() {
      this.evo.missionState = { seed: this.evo.currentSeed, board: this.board, nextRefreshAt: this.nextRefreshAt, rotation: this.rotation };
      this.evo.saveToStorage();
    }
    advance(kind, target) {
      const now = Date.now();
      this.tick(now);
      const rewards = [];
      for (const q of this.board) {
        if (q.done || now >= q.expiresAt || q.kind !== kind || (q.target !== target && q.target !== 'boss')) continue;
        q.progress = Math.min(q.targetCount, q.progress + 1);
        if (q.progress >= q.targetCount) {
          q.done = true;
          this.evo.genePoints += q.gp;
          const first = this.evo.unlockPart(q.part);
          rewards.push(`${q.name}: ${first ? 'mở ' + parts[q.part].name + ', ' : ''}+${q.gp} điểm gen`);
        }
      }
      this.persist(); return rewards;
    }
  }
  window.HYBRID_PARTS = parts;
  window.HybridMissions = HybridMissions;
})();
