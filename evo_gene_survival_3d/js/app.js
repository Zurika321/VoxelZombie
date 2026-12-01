/**
 * Open-world hybrid creature: mix donor body parts and equipped skills, timed
 * hunting contracts, nest guardians and a new seed for every life.
 */
(function () {
  const B = window.BALANCE_CONFIG;
  const CS = window.CombatShapes;

  class EvoGeneSurvivalGame {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas.getContext("2d");

      this.animator = new window.BoneAnimatorRuntime(window.DEFAULT_CREATURE_STUDIO_PACKAGE);
      this.evo = new window.EvolutionGeneManager();
      const restored = this.evo.loadFromStorage();

      this.world = new window.World3DEngine(this.evo.currentSeed);

      this.camera = {
        x: 0,
        y: 16,
        z: -24,
        yaw: 0,
        pitch: 0.46,
        distance: 23,
        cullDistance: 120,
      };

      this.keys = {};
      this.joystick = { active: false, dx: 0, dy: 0, id: null };
      this.cameraDrag = { active: false, lastX: 0, lastY: 0, id: null };

      // Active combat entities
      this.telegraphs = [];        // Windup telegraphs on ground before damage fires
      this.linearProjectiles = []; // Straight & fan projectiles
      this.arcProjectiles = [];    // Parabolic boulders & meteors
      this.groundZones = [];       // Elemental pools (poison / fire)
      this.traps = [];             // Spore & magma mines
      this.particles = [];
      this.lightningArcs = [];     // Visual chain lightning bolts

      this.debugF3 = false;
      this.activeModalTab = "overview";
      this.selectedBreedImplant = "";
      this.lastAwakenedTier = 1;


      this.camlockEnabled = false;
      this.isPointerLocked = false;
      this.lastMousePos = null;
      this.openMenu = "homeModal";
      this.simTime = 0;
      this.initPlayerState();
      this.spawnAIFauna();
      this.missions = new window.HybridMissions(this.evo);
      this.missionUITimer = 0;
      this.bindEvents();
      this.resizeCanvas();
      this.updateAllUI();
      this.renderMissionPanel();
      this.renderHomeModalSummary();

      if (this.evo.v1SkippedNotice) {
        this.pushToast("Phát hiện bản lưu V1 cũ — đã bỏ qua và khởi tạo bản lưu V2 mới!", "#f59e0b");
      } else if (restored) {
        this.pushToast(
          `Đã tải Thế hệ #${this.evo.generation} — Loài: ${this.evo.getCurrentSpecies().name} (Seed: ${this.evo.currentSeed})`
        );
      } else {
        this.pushToast(`Bắt đầu Thế hệ #1 (${this.evo.getCurrentSpecies().name}) tại Seed: ${this.evo.currentSeed}`);
      }

      this.lastTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    initPlayerState() {
      const m = this.evo.getGrowthMetrics();
      const startY = this.world.getTerrainHeight(0, 0);

      const camDist0 = this.camera.distance + m.bodyScale * 4.0;
      this.camera.x = -Math.sin(this.camera.yaw) * camDist0 * Math.cos(this.camera.pitch);
      this.camera.z = -Math.cos(this.camera.yaw) * camDist0 * Math.cos(this.camera.pitch);
      this.camera.y = startY + 1.5 + camDist0 * Math.sin(this.camera.pitch);

      this.animator.activeSpeciesId = this.evo.speciesId;
      this.animator.syncActiveHandles(this.evo.speciesId);

      this.player = {
        id: "player",
        isPlayer: true,
        x: 0,
        y: startY,
        z: 0,
        vx: 0,
        vz: 0,
        facingYaw: 0,
        hp: m.maxHp,
        maxHp: m.maxHp,
        hunger: 100,
        maxHunger: 100,
        stamina: m.maxStamina,
        maxStamina: m.maxStamina,
        isFlying: false,
        flightAltitude: 0,
        animName: "Idle",
        animFrame: 0,
        animTimer: 0,
        actionLockTimer: 0,
        basicAttackCd: 0,
        skillCooldowns: {},
        lastDamagedAt: -999,
        hurtFlashTimer: 0,
        isDead: false,

        // Status Effects, Elemental Stacks, Shields & Dash/Leap state
        poisonStacks: [],
        poisonTickAcc: 0,
        burnStacks: [],
        burnTickAcc: 0,
        frostStacks: [],
        shieldHp: 0,
        shieldTimer: 0,
        cryoShieldCd: 0,
        overchargeTimer: 0,
        slowTimer: 0,
        slowPct: 0,
        rootTimer: 0,
        stunTimer: 0,
        dashState: null,
        leapState: null,
      };

      this.telegraphs = [];
      this.linearProjectiles = [];
      this.arcProjectiles = [];
      this.groundZones = [];
      this.traps = [];
      this.lightningArcs = [];
    }

    findDrySpotAround(angle, baseRadius, rng) {
      let x = Math.cos(angle) * baseRadius;
      let z = Math.sin(angle) * baseRadius;
      for (let attempt = 0; attempt < 18; attempt++) {
        const a = angle + attempt * 0.34 + (rng ? (rng() - 0.5) * 0.12 : 0);
        const r = Math.min(this.world.WORLD_RADIUS - 16, baseRadius + attempt * 3.2);
        const tx = Math.cos(a) * r;
        const tz = Math.sin(a) * r;
        const ty = this.world.getTerrainHeight(tx, tz);
        const tooCloseNest = this.world.nests.some((n) => Math.hypot(tx - n.x, tz - n.z) < 20);
        if (ty > this.world.WATER_LEVEL + 0.45 && !tooCloseNest) {
          x = tx;
          z = tz;
          break;
        }
      }
      return { x, z, y: this.world.getTerrainHeight(x, z) };
    }

    spawnElementalNestsForTier(tier, silent = false) {
      const templates = window.AI_SPECIES_TEMPLATES.filter((t) => t.enabled !== false);
      const elementalDefs = [
        { spId: "magma_frog", reqTier: B.FAUNA.elementalUnlockTiers.magma_frog, nestId: "elem_nest_magma", nestName: "🔥 Miệng Núi Lửa Ếch Nhiệt Nham", owner: "Ếch Dung Nham", angle: 2.65, radius: 66 },
        { spId: "frost_golem", reqTier: B.FAUNA.elementalUnlockTiers.frost_golem, nestId: "elem_nest_frost", nestName: "❄️ Đài Tinh Thể Golem Băng", owner: "Golem Băng Tinh", angle: 4.45, radius: 78 },
        { spId: "storm_construct", reqTier: B.FAUNA.elementalUnlockTiers.storm_construct, nestId: "elem_nest_storm", nestName: "⚡ Trụ Lôi Quang Cổ Đại", owner: "Thực Thể Lôi Quang", angle: 0.95, radius: 86 },
      ];

      for (const def of elementalDefs) {
        if (tier < def.reqTier) continue;
        if (this.world.nests.some((n) => n.id === def.nestId)) continue;
        const tpl = templates.find((t) => t.speciesId === def.spId);
        if (!tpl) continue;

        // Giữ nghiêm trần cứng populationCap: nếu chạm trần thì thu hồi bớt quái roamer xa nhất để nhường chỗ cho Tổ Nguyên Tố
        while (this.creatures.length + 2 > B.FAUNA.populationCap) {
          const roamerIdx = this.creatures.findIndex((c) => c.isRoamer);
          if (roamerIdx === -1) break;
          this.creatures.splice(roamerIdx, 1);
        }
        if (this.creatures.length + 1 > B.FAUNA.populationCap) break;

        const pos = this.findDrySpotAround(def.angle, def.radius, this.world.rng);
        const nest = {
          id: def.nestId,
          x: pos.x,
          z: pos.z,
          y: pos.y,
          name: def.nestName,
          owner: def.owner,
          isHome: false,
          isElemental: true,
        };
        this.world.nests.push(nest);

        const boss = this.createAICreatureInstance(tpl, pos.x + 3.5, pos.z + 1.5, `boss_${def.spId}`, this.world.rng);
        boss.isBoss = true;
        boss.name = `Thủ lĩnh ${tpl.name}`;
        boss.maxHp = Math.round(boss.maxHp * B.FAUNA.bossHpMultiplier);
        boss.hp = boss.maxHp;
        boss.atk = Math.round(boss.atk * B.FAUNA.bossAtkMultiplier);
        boss.scale = Math.min(1.68, boss.scale * 1.34);
        boss.diet = "apex";
        boss.nestId = nest.id;
        boss.homeAnchor = { x: pos.x, z: pos.z };
        this.creatures.push(boss);

        if (this.creatures.length < B.FAUNA.populationCap) {
          const guard = this.createAICreatureInstance(tpl, pos.x - 3.5, pos.z - 2.5, `guard_${def.spId}_0`, this.world.rng);
          guard.nestId = nest.id;
          guard.homeAnchor = { x: pos.x, z: pos.z };
          this.creatures.push(guard);
        }

        if (!silent) {
          this.pushToast(
            `🌋 DỊ BIẾN BẬC ${def.reqTier}: [${def.owner}] phi sinh vật đã xuất hiện tại ${def.nestName}!`,
            "#f97316"
          );
        }
      }
    }

    spawnAIFauna() {
      this.creatures = [];
      this.nextRoamerId = 0;
      this.nextRoamerAt = this.simTime + B.FAUNA.respawnInterval;
      const rng = this.world.rng;
      const power = this.evo.getPowerAssessment();
      this.lastAwakenedTier = power.threatTier;

      const templates = window.AI_SPECIES_TEMPLATES.filter((t) => t.enabled !== false);
      this.world.nests = this.world.nests.filter(
        (n) => !n.id.startsWith("saved_nest_") && !n.id.startsWith("elem_nest_")
      );
      this.world.nests.forEach((n, i) => {
        n.isHome = i === 0;
        n.owner = i === 0 ? "Dòng lai của bạn" : ["Giáp Thú Sừng", "Bọ Cạp Độc", "Thú Sừng Săn Mồi"][i - 1];
      });

      // 1. 3 Tổ Loài Hoang Dã Sinh Học (1 Thủ lĩnh + 1 Hộ vệ mỗi tổ, neo chặt lãnh thổ tổ)
      const guards = ["armored_beetle", "venom_stalker", "horn_predator"].map((id) =>
        templates.find((t) => t.speciesId === id)
      );
      for (let i = 1; i < this.world.nests.length; i++) {
        const n = this.world.nests[i];
        const tpl = guards[(i - 1) % guards.length];
        if (!tpl) continue;
        const boss = this.createAICreatureInstance(tpl, n.x + 3.5, n.z + 2, `boss_${i}`, rng);
        boss.isBoss = true;
        boss.name = `Thủ lĩnh ${tpl.name}`;
        boss.maxHp = Math.round(boss.maxHp * B.FAUNA.bossHpMultiplier);
        boss.hp = boss.maxHp;
        boss.atk = Math.round(boss.atk * B.FAUNA.bossAtkMultiplier);
        boss.scale = Math.min(1.65, boss.scale * 1.35);
        boss.diet = "apex";
        boss.nestId = n.id;
        boss.homeAnchor = { x: n.x, z: n.z };
        this.creatures.push(boss);

        const guard = this.createAICreatureInstance(tpl, n.x - 3, n.z - 3.5, `guard_${i}_0`, rng);
        guard.nestId = n.id;
        guard.homeAnchor = { x: n.x, z: n.z };
        this.creatures.push(guard);
      }

      // 2. Tối đa 3 Tổ Giống Lai Đã Lưu từ các thế hệ trước (Thủ lĩnh dùng trọn bộ kỹ năng đã lưu!)
      for (const [i, saved] of this.evo.savedSpecies.entries()) {
        if (this.creatures.length + 2 > B.FAUNA.populationCap - 2) break;
        const pos = this.findDrySpotAround(1.25 + i * 2.05, 38 + i * 16, rng);
        const nest = {
          id: `saved_nest_${i}`,
          x: pos.x,
          z: pos.z,
          y: pos.y,
          name: `Tổ ${saved.name}`,
          owner: saved.name,
          isHome: false,
        };
        this.world.nests.push(nest);

        const combatSkills = (saved.skills || []).filter(
          (id) => B.SKILLS[id] && !["flight", "heal", "overcharge"].includes(B.SKILLS[id].shape)
        );
        const tpl = {
          ...guards[i % guards.length],
          speciesId: saved.id,
          rigSpeciesId: "proto",
          name: saved.name,
          variants: { ...saved.variants, Weapon: "Không Vũ Khí" },
          specialSkillId: combatSkills[0] || "boss_stomp",
        };

        const boss = this.createAICreatureInstance(tpl, pos.x + 3.5, pos.z + 1.5, `boss_saved_${i}`, rng);
        boss.isBoss = true;
        boss.name = `Thủ lĩnh ${saved.name}`;
        boss.bossSkillPool = combatSkills.length ? [...combatSkills, "boss_stomp"] : ["boss_stomp", "boss_charge"];
        const lvlScale = B.FAUNA.bossHpMultiplier + Math.min(1.8, (Number(saved.bossLevel) || 1) * 0.16);
        boss.maxHp = Math.round(boss.maxHp * lvlScale);
        boss.hp = boss.maxHp;
        boss.atk = Math.round(boss.atk * B.FAUNA.bossAtkMultiplier);
        boss.diet = "apex";
        boss.scale = Math.min(1.66, boss.scale * 1.32);
        boss.nestId = nest.id;
        boss.homeAnchor = { x: pos.x, z: pos.z };
        this.creatures.push(boss);

        const kin = this.createAICreatureInstance(tpl, pos.x - 3, pos.z - 3.5, `saved_kin_${i}_0`, rng);
        kin.nestId = nest.id;
        kin.homeAnchor = { x: pos.x, z: pos.z };
        this.creatures.push(kin);
      }

      // 3. Tổ Nhà của dòng lai (1 Thủ lĩnh đồng tộc + 1 Cá thể đồng tộc)
      const home = this.world.nests[0];
      if (home) {
        const allyTpl = {
          ...templates[0],
          name: "Cùng dòng lai",
          rigSpeciesId: "proto",
          variants: this.evo.getPlayerGroupBlockVariants(),
          diet: "herbivore",
        };
        const ally = this.createAICreatureInstance(allyTpl, home.x + 2.8, home.z - 2.8, "home_kin_0", rng);
        ally.isKin = true;
        ally.nestId = home.id;
        ally.homeAnchor = { x: home.x, z: home.z };
        this.creatures.push(ally);

        const homeBoss = this.createAICreatureInstance(
          { ...allyTpl, name: "Thủ lĩnh dòng lai" },
          home.x - 3.2,
          home.z + 2.2,
          "home_boss",
          rng
        );
        homeBoss.isKin = true;
        homeBoss.isBoss = true;
        homeBoss.nestId = home.id;
        homeBoss.homeAnchor = { x: home.x, z: home.z };
        homeBoss.maxHp *= 3;
        homeBoss.hp = homeBoss.maxHp;
        homeBoss.scale *= 1.28;
        this.creatures.push(homeBoss);
      }

      // 4. Triệu hồi Tổ Phi Sinh Vật / Nguyên Tố nếu Player đã đạt ngưỡng Bậc Nguy Hiểm
      this.spawnElementalNestsForTier(power.threatTier, true);

      // 5. Quái Hoang Dã Lang Thang (Roamers) — tuân thủ nghiêm trần cứng & mật độ vùng
      const eligibleRoamers = templates.filter((t) => (t.minThreatTier || 1) <= power.threatTier);
      const maxRoamersToSpawn = Math.max(
        0,
        Math.min(B.FAUNA.roamingTarget, B.FAUNA.populationCap - this.creatures.length)
      );
      for (let i = 0; i < maxRoamersToSpawn; i++) {
        this.spawnRoamer(eligibleRoamers[i % eligibleRoamers.length], 24);
      }

      this.scaleEnemyStats();
    }

    spawnRoamer(template, minPlayerDistance) {
      if (!template) return false;
      if (this.creatures.length >= B.FAUNA.populationCap) return false;
      const roamers = this.creatures.filter((c) => c.isRoamer);
      if (roamers.length >= B.FAUNA.roamingTarget) return false;
      const sameSpeciesCount = roamers.filter((c) => c.speciesId === template.speciesId).length;
      if (sameSpeciesCount >= B.FAUNA.maxPerSpecies) return false;

      const rng = this.world.rng;
      const home = this.world.nests.find((n) => n.isHome);

      for (let attempt = 0; attempt < 22; attempt++) {
        const angle = rng() * Math.PI * 2;
        const distance = 20 + Math.sqrt(rng()) * (this.world.WORLD_RADIUS - 28);
        const x = Math.cos(angle) * distance;
        const z = Math.sin(angle) * distance;

        if (Math.hypot(x - this.player.x, z - this.player.z) < minPlayerDistance) continue;
        if (home && template.diet !== "herbivore" && Math.hypot(x - home.x, z - home.z) < B.FAUNA.homeSafeRadius) {
          continue;
        }
        if (this.world.nests.some((n) => Math.hypot(x - n.x, z - n.z) < 12)) continue;
        if (!template.isFlier && this.world.getTerrainHeight(x, z) <= this.world.WATER_LEVEL + 0.1) continue;
        if (this.creatures.some((c) => Math.hypot(x - c.x, z - c.z) < B.FAUNA.minCreatureSpacing)) continue;

        // Kiểm tra mật độ cục bộ không vượt quá maxClusterCount trong bán kính 28m
        const nearbyCount = this.creatures.filter(
          (c) => !c.isKin && Math.hypot(x - c.x, z - c.z) <= B.FAUNA.localClusterRadius
        ).length;
        if (nearbyCount >= B.FAUNA.maxClusterCount) continue;

        const creature = this.createAICreatureInstance(template, x, z, `wild_${this.nextRoamerId++}`, rng);
        creature.isRoamer = true;
        this.creatures.push(creature);
        return true;
      }
      return false;
    }

    /**
     * Tăng sức mạnh toàn bộ Quái & Thủ lĩnh bám sát PowerScore (Cấp trưởng thành, Số lần sinh sản,
     * Bộ phận sinh học/nguyên tố đã cấy, Kỹ năng chủ động và Cấp nhánh gen bị động của Player).
     */
    scaleEnemyStats() {
      const power = this.evo.getPowerAssessment();
      if (power.threatTier > (this.lastAwakenedTier || 1)) {
        this.lastAwakenedTier = power.threatTier;
        this.spawnElementalNestsForTier(power.threatTier, false);
        this.missions?.tick(Date.now());
        this.renderMissionPanel?.();
      }

      for (const c of this.creatures) {
        if (c.isKin) continue;
        c.unscaledHp ??= c.maxHp;
        c.unscaledAtk ??= c.atk;
        c.unscaledPoison ??= c.poisonAtk || 0;
        c.unscaledBurn ??= c.burnAtk || 0;
        c.unscaledSpeed ??= c.speed;
        c.unscaledScale ??= c.scale;
        c.unscaledEpDrop ??= c.epDrop;

        const nextMaxHp = Math.max(10, Math.round(c.unscaledHp * power.hpMult));
        if (nextMaxHp !== c.maxHp) {
          const ratio = c.maxHp > 0 ? c.hp / c.maxHp : 1;
          c.maxHp = nextMaxHp;
          c.hp = Math.max(1, Math.round(nextMaxHp * ratio));
        }
        c.atk = Math.max(2, Math.round(c.unscaledAtk * power.atkMult));
        c.poisonAtk = Number((c.unscaledPoison * power.atkMult).toFixed(2));
        c.burnAtk = Number((c.unscaledBurn * power.atkMult).toFixed(2));
        c.speed = Number((c.unscaledSpeed * power.speedMult).toFixed(2));
        c.scale = Number(Math.min(1.75, c.unscaledScale + (c.isBoss ? power.scaleBonus * 0.5 : power.scaleBonus)).toFixed(2));
        c.epDrop = Math.round(c.unscaledEpDrop * power.epMult);
      }
    }

    createAICreatureInstance(tpl, x, z, id, rngFn = Math.random) {
      const y = this.world.getTerrainHeight(x, z);
      const sizeVar = Number((tpl.baseScale * (0.93 + rngFn() * 0.16)).toFixed(2));
      const maxHp = Math.round(tpl.baseHp * (0.94 + rngFn() * 0.14));

      const pBase = B.AI_PURSUIT.patienceMax[tpl.diet] || 8.5;
      const [pMin, pMax] = B.AI_PURSUIT.patienceRandomRange;
      const pMult = pMin + rngFn() * (pMax - pMin);
      const patienceMax = Number((pBase * pMult).toFixed(2));

      return {
        id,
        isPlayer: false,
        speciesId: tpl.speciesId,
        rigSpeciesId: tpl.rigSpeciesId || "proto",
        isElemental: !!tpl.isElemental,
        name: tpl.name,
        diet: tpl.diet,
        x,
        y,
        z,
        vx: 0,
        vz: 0,
        facingYaw: rngFn() * Math.PI * 2,
        scale: sizeVar,
        hp: maxHp,
        maxHp,
        atk: tpl.baseAtk,
        poisonAtk: tpl.poisonAtk || 0,
        burnAtk: tpl.burnAtk || 0,
        speed: tpl.speed,
        isFlier: !!tpl.isFlier,
        flightAltitude: tpl.isFlier ? 2.6 : 0,
        epDrop: tpl.epDrop,
        geneDrop: tpl.geneDrop,
        specialSkillId: tpl.specialSkillId || null,
        secondarySkillId: tpl.secondarySkillId || null,
        bossSkillPool: null,
        homeAnchor: null,
        variants: { ...tpl.variants },
        tint: tpl.tint,
        animName: "Idle",
        animFrame: Math.floor(rngFn() * 12),
        animTimer: 0,
        actionLockTimer: 0,

        aiState: "wander",
        aiTimer: 1.0 + rngFn() * 2.5,
        stateTimer: 0,
        targetPos: null,
        chaseOrigin: { x, z },
        patience: patienceMax,
        patienceMax,
        chaseStamina: B.AI_PURSUIT.staminaMax,
        chaseStaminaMax: B.AI_PURSUIT.staminaMax,
        provokedByPlayer: false,

        attackCd: 0,
        specialSkillCd: 1.6 + rngFn() * 1.8,

        poisonStacks: [],
        poisonTickAcc: 0,
        burnStacks: [],
        burnTickAcc: 0,
        frostStacks: [],
        shieldHp: 0,
        shieldTimer: 0,
        slowTimer: 0,
        slowPct: 0,
        rootTimer: 0,
        stunTimer: 0,
        dashState: null,
        leapState: null,
      };
    }

    pushToast(msg, borderColor = "#2dd4bf") {
      const stack = document.getElementById("toastStack");
      if (!stack) return;
      const el = document.createElement("div");
      el.className = "toast-msg";
      el.style.borderLeftColor = borderColor;
      el.textContent = msg;
      stack.appendChild(el);

      while (stack.children.length > 5) {
        stack.removeChild(stack.firstChild);
      }
      setTimeout(() => {
        if (el.parentNode === stack) {
          stack.removeChild(el);
        }
      }, 4800);
    }

    resizeCanvas() {
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    }

    bindEvents() {
      window.addEventListener("resize", () => this.resizeCanvas());

      // Block browser right-click context menu everywhere in the game
      window.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }, { capture: true });

      document.addEventListener("pointerlockchange", () => {
        this.isPointerLocked = document.pointerLockElement === this.canvas;
        if (!this.isPointerLocked && this.camlockEnabled && this.openMenu) {
          this.setCamlock(false);
        }
        this.updateCamlockUI();
      });

      window.addEventListener("keydown", (e) => {
        const k = e.key.toLowerCase();
        if (e.target.matches?.("input, textarea, select, [contenteditable=true]")) return;
        if (e.key === "Shift" && !this.openMenu && !e.repeat) {
          e.preventDefault();
          this.toggleCamlock();
          return;
        }
        if (e.key === "Escape" && !this.openMenu) {
          if (this.camlockEnabled) {
            this.setCamlock(false);
            return;
          }
        }
        if ((k === "c" || k === "tab") && this.openMenu !== "reproModal" && this.openMenu !== "homeModal") {
          e.preventDefault();
          if (!e.repeat) this.toggleModal();
          return;
        }
        if (this.openMenu) return;
        if (k === "f") {
          if (!e.repeat) this.toggleFlight();
          return;
        }
        if (e.key === "F3") {
          e.preventDefault();
          this.debugF3 = !this.debugF3;
          this.pushToast(
            `Lớp Debug AI (F3): ${this.debugF3 ? "ĐÃ BẬT (State / Kiên nhẫn / Thể lực)" : "ĐÃ TẮT"}`,
            "#38bdf8"
          );
          return;
        }
        this.keys[k] = true;
        if (k === " " || k === "1") {
          e.preventDefault();
          this.performBasicAttack();
        } else if (k === "2") {
          this.useActiveSkillSlot(0);
        } else if (k === "3") {
          this.useActiveSkillSlot(1);
        } else if (k === "4") {
          this.useActiveSkillSlot(2);
        } else if (k === "g") {
          this.openReproductionModal();
        }
      });

      window.addEventListener("keyup", (e) => {
        this.keys[e.key.toLowerCase()] = false;
      });

      // Virtual Joystick
      const joyZone = document.getElementById("joystickZone");
      const joyKnob = document.getElementById("joystickKnob");
      const maxRad = 40;

      const updateJoy = (clientX, clientY) => {
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRad) {
          dx = (dx / dist) * maxRad;
          dy = (dy / dist) * maxRad;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.joystick.dx = dx / maxRad;
        this.joystick.dy = dy / maxRad;
      };

      const resetJoy = () => {
        this.joystick.active = false;
        this.joystick.dx = 0;
        this.joystick.dy = 0;
        this.joystick.id = null;
        joyKnob.style.transform = "translate(0px, 0px)";
      };

      joyZone.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        joyZone.setPointerCapture(e.pointerId);
        this.joystick.active = true;
        this.joystick.id = e.pointerId;
        updateJoy(e.clientX, e.clientY);
      });
      joyZone.addEventListener("pointermove", (e) => {
        if (!this.joystick.active || this.joystick.id !== e.pointerId) return;
        updateJoy(e.clientX, e.clientY);
      });
      joyZone.addEventListener("pointerup", (e) => {
        if (this.joystick.id === e.pointerId) resetJoy();
      });
      joyZone.addEventListener("pointercancel", (e) => {
        if (this.joystick.id === e.pointerId) resetJoy();
      });

      // Camera Rotation: Roblox-style Camlock (Pointer Lock / Shift Lock) + Touch/Left-Drag (Right-Click rotation disabled!)
      this.canvas.addEventListener("mousedown", (e) => {
        if (e.button === 2) {
          e.preventDefault();
          e.stopPropagation();
          return false;
        }
      });

      this.canvas.addEventListener("pointerdown", (e) => {
        // Strictly ignore right-click (e.button === 2) so right-click never rotates camera
        if (e.button === 2) {
          e.preventDefault();
          return;
        }
        if (this.openMenu) return;

        if (this.camlockEnabled) {
          if (document.pointerLockElement !== this.canvas) {
            try {
              this.canvas.requestPointerLock?.();
            } catch (_) {}
          }
          // In Roblox Camlock mode, left-clicking on canvas triggers Basic Attack
          if (e.button === 0) {
            this.performBasicAttack();
          }
          return;
        }

        // Only allow left-button drag (button 0) or touch drag when Camlock is OFF
        if (e.button === 0 || e.pointerType === "touch") {
          this.cameraDrag.active = true;
          this.cameraDrag.id = e.pointerId;
          this.cameraDrag.lastX = e.clientX;
          this.cameraDrag.lastY = e.clientY;
        }
      });

      window.addEventListener("mousemove", (e) => {
        if (this.openMenu || !this.camlockEnabled) {
          this.lastMousePos = { x: e.clientX, y: e.clientY };
          return;
        }
        let dx = 0;
        let dy = 0;
        if (document.pointerLockElement === this.canvas || typeof e.movementX === "number") {
          dx = e.movementX || 0;
          dy = e.movementY || 0;
        }
        // Fallback if iframe sandbox blocks native pointerLock movementX
        if (dx === 0 && dy === 0 && this.lastMousePos && document.pointerLockElement !== this.canvas) {
          dx = e.clientX - this.lastMousePos.x;
          dy = e.clientY - this.lastMousePos.y;
        }
        this.lastMousePos = { x: e.clientX, y: e.clientY };

        if (dx !== 0 || dy !== 0) {
          this.camera.yaw += dx * 0.0052;
          this.camera.pitch = Math.max(0.20, Math.min(0.85, this.camera.pitch + dy * 0.0038));
          // In Roblox Shift-Lock, character aligns facing direction with camera yaw
          if (!this.player.isDead && !this.player.dashState) {
            this.player.facingYaw = this.camera.yaw;
          }
        }
      });

      window.addEventListener("pointermove", (e) => {
        if (this.camlockEnabled) return;
        if (!this.cameraDrag.active || this.cameraDrag.id !== e.pointerId) return;
        const dx = e.clientX - this.cameraDrag.lastX;
        const dy = e.clientY - this.cameraDrag.lastY;
        this.cameraDrag.lastX = e.clientX;
        this.cameraDrag.lastY = e.clientY;
        this.camera.yaw += dx * 0.0075;
        this.camera.pitch = Math.max(0.22, Math.min(0.85, this.camera.pitch + dy * 0.005));
      });

      window.addEventListener("pointerup", (e) => {
        if (this.cameraDrag.id === e.pointerId) {
          this.cameraDrag.active = false;
          this.cameraDrag.id = null;
        }
      });

      // 4 Action Bar Buttons
      document.getElementById("btnSlotBasic").addEventListener("click", (e) => {
        e.stopPropagation();
        this.performBasicAttack();
      });
      for (let i = 0; i < 3; i++) {
        document.getElementById(`btnSlotSkill${i}`).addEventListener("click", (e) => {
          e.stopPropagation();
          this.useActiveSkillSlot(i);
        });
      }

      document.getElementById("btnFlight").addEventListener("click", () => this.toggleFlight());
      document.getElementById("btnCamlock").addEventListener("click", () => this.toggleCamlock());
      document.getElementById("btnHomeMenu").addEventListener("click", () => {
        this.renderHomeModalSummary();
        this.setMenu("homeModal");
      });

      // Home Screen (Trang Chính) Buttons
      document.getElementById("btnStartContinueGame").addEventListener("click", () => {
        this.setMenu(null);
      });
      document.getElementById("btnHomeRandomSeed").addEventListener("click", () => {
        const randSeed = this.evo.generateNewSeed(1);
        document.getElementById("homeSeedInput").value = randSeed;
      });
      document.getElementById("btnStartNewLineage").addEventListener("click", () => {
        const customSeed = document.getElementById("homeSeedInput").value.trim() || this.evo.generateNewSeed(1);
        localStorage.removeItem(this.evo.STORAGE_KEY);
        localStorage.removeItem(this.evo.LEGACY_KEY_V1);
        this.evo.resetToFreshLineage(customSeed);
        this.evo.saveToStorage();
        this.world.initWithSeed(this.evo.currentSeed);
        this.initPlayerState();
        this.spawnAIFauna();
        this.missions = new window.HybridMissions(this.evo);
        this.updateAllUI();
        this.renderMissionPanel();
        this.setMenu(null);
        this.pushToast(`Đã khởi tạo thế giới mới tại Seed: ${this.evo.currentSeed}`, "#2dd4bf");
      });

      // Top HUD Buttons
      document.getElementById("btnOpenCharModal").addEventListener("click", () => this.toggleModal(true));
      document.getElementById("btnCloseModal").addEventListener("click", () => this.toggleModal(false));
      document.getElementById("btnReproduce").addEventListener("click", () => this.openReproductionModal());
      document.getElementById("btnResetLineage").addEventListener("click", () => this.resetAllProgress());

      const btnCloseRepro = document.getElementById("btnCloseReproModal");
      if (btnCloseRepro) {
        btnCloseRepro.addEventListener("click", () => {
          this.setMenu(null);
        });
      }

      // Modal Tabs
      document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          this.activeModalTab = btn.dataset.tab;
          this.renderModalContent();
        });
      });
    }

    // =========================================================================
    // STEP 1: UNIFIED DATA-DRIVEN SKILL & TELEGRAPH EXECUTION (Player & AI)
    // =========================================================================

    /**
     * Slot 1: a biological basic attack; its gene effect can be selected.
     */
    performBasicAttack() {
      if (this.openMenu || this.player.isDead || this.player.stunTimer > 0 || this.player.basicAttackCd > 0) return;

      const sp = this.evo.getCurrentSpecies();
      const skillDef = this.evo.getEffectiveSkillParams(sp.basicSkillId);
      if (!skillDef) return;

      const m = this.evo.getGrowthMetrics();
      const atkBuff = this.player.overchargeTimer > 0 ? 1.25 : 1.0;
      this.player.basicAttackCd = skillDef.cooldown;
      this.queueSkillWithWindup(this.player, skillDef, Math.round(m.baseAtk * atkBuff), m.bodyScale);

      this.checkFoodHarvest(3.6);
    }

    /**
     * Slots 2, 3, 4: skills unlocked ONLY from body parts already grafted at reproduction.
     */
    useActiveSkillSlot(slotIdx) {
      if (this.openMenu || this.player.isDead || this.player.stunTimer > 0) return;
      const skillId = this.evo.equippedSkills[slotIdx];
      if (!skillId) {
        this.pushToast(
          `Ô ${slotIdx + 2} chưa gắn kỹ năng. Hoàn thành nhiệm vụ lấy Mẫu Phôi → Chọn CẤY khi Sinh Sản tại Tổ Nhà → Mở Hồ sơ [C] gán kỹ năng!`,
          "#f59e0b"
        );
        return;
      }

      const skillDef = this.evo.getEffectiveSkillParams(skillId);
      if (!skillDef) return;

      const cdLeft = this.player.skillCooldowns[skillId] || 0;
      if (cdLeft > 0) {
        this.pushToast(`[${skillDef.name}] đang hồi chiêu (${cdLeft.toFixed(1)}s)`, "#f59e0b");
        return;
      }

      if (this.player.stamina < skillDef.staminaCost) {
        this.pushToast(`Không đủ Thể lực để dùng [${skillDef.name}]!`, "#f43f5e");
        return;
      }

      if ((skillDef.shape === "dash_capsule" || skillDef.shape === "leap_slam") && this.player.rootTimer > 0) {
        this.pushToast("Đang bị Trói Chân, không thể dùng kỹ năng Lướt / Nhảy!", "#f43f5e");
        return;
      }

      this.player.stamina -= skillDef.staminaCost;
      this.player.skillCooldowns[skillId] = skillDef.cooldown;

      if (skillDef.shape === "flight") {
        this.toggleFlight();
        this.updateAllUI();
        return;
      }
      if (skillDef.shape === "heal") {
        const healAmt = Math.round(this.player.maxHp * (skillDef.healPct || 0.30));
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
        if (skillDef.cleansePoison) {
          if (this.player.poisonStacks.length) this.player.poisonStacks.pop();
          if (this.player.burnStacks.length) this.player.burnStacks.pop();
        }
        this.pushToast(`🌿 Tái Sinh: Hồi +${healAmt} HP và thanh tẩy độc/cháy!`, "#34d399");
        this.updateAllUI();
        return;
      }
      if (skillDef.shape === "overcharge") {
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + (skillDef.staminaRestore || 40));
        this.player.overchargeTimer = skillDef.buffDuration || 5.5;
        this.particles.push({
          x: this.player.x,
          y: this.player.y + 1.0,
          z: this.player.z,
          color: "#fde047",
          radius: 4.0,
          life: 0.45,
          maxLife: 0.45,
        });
        this.pushToast("⚡ Quá Tải Năng Lượng: +40 Thể lực, +28% Tốc chạy & +25% Sát thương!", "#fde047");
        this.updateAllUI();
        return;
      }

      const m = this.evo.getGrowthMetrics();
      const atkBuff = this.player.overchargeTimer > 0 ? 1.25 : 1.0;
      this.queueSkillWithWindup(this.player, skillDef, Math.round(m.baseAtk * atkBuff), m.bodyScale);
    }

    findBestAimLanding(caster, yaw, maxRange, defaultRange, searchConeDeg = 70) {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      let bestTarget = null;
      let bestDist = Infinity;
      const pool = caster.isPlayer ? this.creatures : [this.player];
      for (const t of pool) {
        if (!t || t.isDead || t.hp <= 0 || (caster.isPlayer && t.isKin)) continue;
        const d = Math.hypot(t.x - caster.x, t.z - caster.z);
        if (d <= maxRange && (!caster.isPlayer || CS.hitCone(caster, yaw, maxRange, searchConeDeg, t, 0.8))) {
          if (d < bestDist) {
            bestDist = d;
            bestTarget = t;
          }
        }
      }
      const pt = bestTarget
        ? { x: bestTarget.x, z: bestTarget.z }
        : { x: caster.x + fx * defaultRange, z: caster.z + fz * defaultRange };
      this.clampToWorldBounds(pt);
      return pt;
    }

    queueSkillWithWindup(caster, skillDef, baseAtk, casterScale = 1.0) {
      caster.animName = skillDef.anim || "Attack";
      caster.animFrame = 0;
      caster.actionLockTimer = Math.max(0.32, (skillDef.windup || 0.15) + 0.20);

      const yaw = caster.facingYaw;
      let targetLanding = null;
      let meteorLandings = null;

      if (skillDef.shape === "arc_projectile" || skillDef.shape === "leap_slam") {
        targetLanding = this.findBestAimLanding(
          caster,
          yaw,
          skillDef.maxRange || 16.0,
          skillDef.defaultRange || Math.min(12.0, skillDef.maxRange || 12.0),
          skillDef.searchConeDeg || 75
        );
      } else if (skillDef.shape === "meteor_barrage") {
        const center = this.findBestAimLanding(caster, yaw, skillDef.maxRange || 22.0, 13.0, 85);
        const count = skillDef.meteorCount || 3;
        const spread = skillDef.spreadRadius || 4.2;
        meteorLandings = [];
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + yaw;
          const r = i === 0 ? 0.6 : spread * (0.65 + (i % 2) * 0.35);
          const pt = { x: center.x + Math.cos(ang) * r, z: center.z + Math.sin(ang) * r };
          this.clampToWorldBounds(pt);
          meteorLandings.push(pt);
        }
      }

      const effRange =
        (skillDef.baseRange || skillDef.range || skillDef.dashDistance || 5.0) +
        (skillDef.scaleRangeMult || 0) * casterScale;

      this.telegraphs.push({
        caster,
        skillDef,
        baseAtk,
        casterScale,
        x: caster.x,
        z: caster.z,
        yaw,
        effRange,
        targetLanding,
        meteorLandings,
        remaining: skillDef.windup || 0.15,
        totalWindup: Math.max(0.05, skillDef.windup || 0.15),
      });
    }

    executeTelegraphPayload(tg) {
      const { caster, skillDef, baseAtk } = tg;
      if (!caster || caster.isDead || caster.hp <= 0 || caster.stunTimer > 0) return;

      const origin = { x: caster.x, z: caster.z };
      const yaw = tg.yaw;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const enrageAtkMult =
        !caster.isPlayer && caster.isBoss && caster.hp <= caster.maxHp * B.FAUNA.bossEnrageThreshold
          ? B.FAUNA.bossEnrageAtkMult
          : 1.0;
      const rawDmg = Math.max(1, Math.round(baseAtk * (skillDef.atkMult || 1.0) * enrageAtkMult));
      const targets = caster.isPlayer ? this.creatures.slice() : [this.player];

      if (skillDef.grantShieldPct) {
        caster.shieldHp = Math.round(caster.maxHp * skillDef.grantShieldPct);
        caster.shieldTimer = skillDef.shieldDuration || 5.0;
      }

      if (skillDef.shape === "cone") {
        const range = tg.effRange;
        for (const t of targets) {
          if (t.isDead || t.hp <= 0) continue;
          const tRad = (t.scale || 1.0) * 0.7;
          if (CS.hitCone(origin, yaw, range, skillDef.angleDeg, t, tRad)) {
            this.applyHitToTarget(caster, t, rawDmg, skillDef, yaw);
          }
        }
        // Ếch Lửa phun lửa để lại thảm dung nham nóng chảy phía trước!
        if (skillDef.spawnFlamePool) {
          const poolDist = Math.min(range * 0.62, 5.5);
          const gx = origin.x + fx * poolDist;
          const gz = origin.z + fz * poolDist;
          this.spawnGroundZone(caster, gx, gz, skillDef);
          this.particles.push({
            x: gx,
            y: this.world.getTerrainHeight(gx, gz) + 0.8,
            z: gz,
            color: skillDef.particleColor || "#f97316",
            radius: skillDef.zoneRadius || 3.2,
            life: 0.45,
            maxLife: 0.45,
          });
        }
      } else if (skillDef.shape === "circle" || skillDef.shape === "shield_burst") {
        if (skillDef.shape === "shield_burst" && skillDef.shieldPct) {
          caster.shieldHp = Math.round(caster.maxHp * skillDef.shieldPct);
          caster.shieldTimer = skillDef.shieldDuration || 6.0;
          if (caster.isPlayer) {
            this.pushToast(`🛡️ Đã kích hoạt Khiên Băng (${caster.shieldHp} Lá chắn)!`, "#38bdf8");
          }
        }
        const radius = skillDef.radius || 6.0;
        for (const t of targets) {
          if (t.isDead || t.hp <= 0) continue;
          const tRad = (t.scale || 1.0) * 0.7;
          if (CS.hitCircle(origin, radius, t, tRad)) {
            this.applyHitToTarget(caster, t, rawDmg, skillDef, Math.atan2(t.x - origin.x, t.z - origin.z));
          }
        }
        if (skillDef.spawnRingTraps) {
          for (let k = 0; k < skillDef.spawnRingTraps; k++) {
            const a = yaw + (k % 2 === 0 ? 0.65 : -0.65);
            const tx = origin.x + Math.sin(a) * 5.2;
            const tz = origin.z + Math.cos(a) * 5.2;
            const pt = { x: tx, z: tz };
            this.clampToWorldBounds(pt);
            this.traps.push({
              caster,
              skillDef: B.SKILLS.venom_trap,
              x: pt.x,
              y: this.world.getTerrainHeight(pt.x, pt.z),
              z: pt.z,
              armTimer: 0.5,
              life: 14.0,
              radius: 2.5,
              dmg: Math.round(rawDmg * 0.85),
            });
          }
        }
        this.particles.push({
          x: origin.x,
          y: this.world.getTerrainHeight(origin.x, origin.z) + 0.5,
          z: origin.z,
          color: skillDef.particleColor || "#f59e0b",
          radius,
          life: 0.42,
          maxLife: 0.42,
        });
      } else if (skillDef.shape === "linear_projectile") {
        const muzzleX = origin.x + fx * 1.6;
        const muzzleZ = origin.z + fz * 1.6;
        this.linearProjectiles.push({
          caster,
          skillDef,
          x: muzzleX,
          y: this.world.getTerrainHeight(muzzleX, muzzleZ) + 1.3,
          z: muzzleZ,
          vx: fx * skillDef.speed,
          vz: fz * skillDef.speed,
          traveled: 0,
          maxRange: skillDef.range,
          radius: skillDef.projectileRadius || 1.2,
          dmg: rawDmg,
          color: skillDef.color || "#a3e635",
        });
      } else if (skillDef.shape === "fan_projectiles") {
        const count = Math.max(2, skillDef.projectileCount || 3);
        const spreadRad = ((skillDef.spreadDeg || 36) * Math.PI) / 180;
        for (let i = 0; i < count; i++) {
          const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
          const a = yaw + frac * spreadRad;
          const vx = Math.sin(a) * skillDef.speed;
          const vz = Math.cos(a) * skillDef.speed;
          const mx = origin.x + Math.sin(a) * 1.5;
          const mz = origin.z + Math.cos(a) * 1.5;
          this.linearProjectiles.push({
            caster,
            skillDef,
            x: mx,
            y: this.world.getTerrainHeight(mx, mz) + 1.3,
            z: mz,
            vx,
            vz,
            traveled: 0,
            maxRange: skillDef.range || 24,
            radius: skillDef.projectileRadius || 1.1,
            dmg: rawDmg,
            color: skillDef.color || "#38bdf8",
          });
        }
      } else if (skillDef.shape === "arc_projectile") {
        const land = tg.targetLanding || { x: origin.x + fx * 14, z: origin.z + fz * 14 };
        const startY = this.world.getTerrainHeight(origin.x, origin.z) + 1.8;
        const endY = this.world.getTerrainHeight(land.x, land.z);
        this.arcProjectiles.push({
          caster,
          skillDef,
          startX: origin.x,
          startY,
          startZ: origin.z,
          endX: land.x,
          endY,
          endZ: land.z,
          x: origin.x,
          y: startY,
          z: origin.z,
          elapsed: 0,
          duration: skillDef.flightDuration || 0.85,
          arcHeight: 7.5,
          explosionRadius: skillDef.explosionRadius || 3.2,
          dmg: rawDmg,
          color: skillDef.boulderColor || "#b45309",
        });
      } else if (skillDef.shape === "meteor_barrage") {
        const pts = tg.meteorLandings || [{ x: origin.x + fx * 12, z: origin.z + fz * 12 }];
        pts.forEach((land, idx) => {
          const endY = this.world.getTerrainHeight(land.x, land.z);
          this.arcProjectiles.push({
            caster,
            skillDef,
            startX: land.x - fx * 3,
            startY: endY + 18 + idx * 3,
            startZ: land.z - fz * 3,
            endX: land.x,
            endY,
            endZ: land.z,
            x: land.x,
            y: endY + 18,
            z: land.z,
            elapsed: -idx * 0.14,
            duration: skillDef.flightDuration || 0.6,
            arcHeight: 2.5,
            explosionRadius: skillDef.explosionRadius || 3.4,
            dmg: rawDmg,
            color: skillDef.boulderColor || "#fde047",
          });
        });
      } else if (skillDef.shape === "leap_slam") {
        const land = tg.targetLanding || { x: origin.x + fx * 10, z: origin.z + fz * 10 };
        caster.leapState = {
          startX: origin.x,
          startZ: origin.z,
          endX: land.x,
          endZ: land.z,
          elapsed: 0,
          duration: skillDef.leapDuration || 0.5,
          arcHeight: 5.5,
          dmg: rawDmg,
          skillDef,
        };
      } else if (skillDef.shape === "trap") {
        const myTraps = this.traps.filter((tr) => tr.caster === caster);
        if (myTraps.length >= (skillDef.maxTraps || 3)) {
          const oldest = myTraps[0];
          const idx = this.traps.indexOf(oldest);
          if (idx !== -1) this.traps.splice(idx, 1);
        }
        this.traps.push({
          caster,
          skillDef,
          x: origin.x,
          y: this.world.getTerrainHeight(origin.x, origin.z),
          z: origin.z,
          armTimer: skillDef.armDelay || 0.7,
          life: skillDef.duration || 22.0,
          radius: skillDef.triggerRadius || 2.7,
          dmg: rawDmg,
        });
        if (caster.isPlayer) {
          this.pushToast(`Đã đặt [${skillDef.name}]!`, skillDef.trapElement === "fire" ? "#f97316" : "#a3e635");
        }
      } else if (skillDef.shape === "dash_capsule") {
        const spd = skillDef.dashSpeed || 29.0;
        caster.dashState = {
          vx: fx * spd,
          vz: fz * spd,
          yaw,
          remaining: skillDef.dashDuration || 0.30,
          capsuleWidth: skillDef.capsuleWidth || 2.6,
          dmg: rawDmg,
          skillDef,
          hitSet: new Set(),
        };
      }
    }

    absorbDamageWithShield(entity, dmg) {
      if (!entity.shieldHp || entity.shieldHp <= 0) return dmg;
      if (entity.shieldHp >= dmg) {
        entity.shieldHp -= dmg;
        return 0;
      }
      const leftover = dmg - entity.shieldHp;
      entity.shieldHp = 0;
      entity.shieldTimer = 0;
      return leftover;
    }

    triggerShockChain(attacker, primaryTarget, baseHitDmg, maxJumps) {
      if (!maxJumps || maxJumps <= 0) return;
      const pool = attacker.isPlayer ? this.creatures : [];
      if (!pool.length) return;
      const visited = new Set([primaryTarget.id]);
      let curr = primaryTarget;
      const chainDmg = Math.max(2, Math.round(baseHitDmg * (B.STATUS.shockChainRatio || 0.45)));

      for (let j = 0; j < maxJumps; j++) {
        let nearest = null;
        let bestD = B.STATUS.shockChainRadius || 6.0;
        for (const cand of pool) {
          if (!cand || cand.hp <= 0 || cand.isKin || visited.has(cand.id)) continue;
          const d = Math.hypot(cand.x - curr.x, cand.z - curr.z);
          if (d <= bestD) {
            bestD = d;
            nearest = cand;
          }
        }
        if (!nearest) break;
        visited.add(nearest.id);
        this.lightningArcs.push({
          x0: curr.x,
          y0: curr.y + 1.2,
          z0: curr.z,
          x1: nearest.x,
          y1: nearest.y + 1.2,
          z1: nearest.z,
          life: 0.28,
        });
        this.damageAICreature(nearest, chainDmg);
        this.onAICreatureDamagedByPlayer(nearest);
        curr = nearest;
      }
    }

    applyHitToTarget(attacker, target, rawDmg, skillDef, hitYaw) {
      if (!target || target.isDead || target.hp <= 0 || (attacker.isPlayer && target.isKin)) return;

      let finalDmg = rawDmg;

      if (target.isPlayer) {
        const passives = this.evo.getPassiveBonuses();
        const physRed = Math.min(72, passives.physDamageReductionPct);
        finalDmg = Math.max(1, Math.round(finalDmg * (1 - physRed / 100)));
        const unshielded = this.absorbDamageWithShield(target, finalDmg);
        target.hp -= unshielded;
        target.lastDamagedAt = this.simTime;
        target.hurtFlashTimer = 0.25;

        if (passives.thornReflectPct > 0 && attacker && !attacker.isPlayer && (skillDef.shape === "cone" || skillDef.shape === "dash_capsule")) {
          const reflectDmg = Math.max(1, Math.round((rawDmg * passives.thornReflectPct) / 100));
          this.damageAICreature(attacker, reflectDmg);
        }

        if (attacker && !attacker.isPlayer) {
          this.boostAIPatienceOnCombat(attacker);
          if (attacker.poisonAtk > 0) {
            this.addPoisonStack(target, attacker.poisonAtk, B.STATUS.poisonDuration);
          }
          if (attacker.burnAtk > 0) {
            this.addBurnStack(target, attacker.burnAtk, B.STATUS.burnDuration);
          }
        }
      } else {
        const unshielded = this.absorbDamageWithShield(target, finalDmg);
        if (unshielded > 0) {
          this.damageAICreature(target, unshielded);
        }

        if (attacker && attacker.isPlayer) {
          const passives = this.evo.getPassiveBonuses();
          if (passives.lifestealPct > 0) {
            const heal = Math.max(1, Math.round((finalDmg * passives.lifestealPct) / 100));
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
          }
          if (skillDef.shockChain && target.hp > 0) {
            this.triggerShockChain(attacker, target, finalDmg, skillDef.shockChain);
          }
          this.onAICreatureDamagedByPlayer(target);
        }
      }

      if (skillDef.addPoisonStacks) {
        const pDmg = skillDef.poisonDmgPerSec || B.STATUS.poisonBaseDmgPerStack;
        const pDur = skillDef.poisonDuration || B.STATUS.poisonDuration;
        for (let s = 0; s < skillDef.addPoisonStacks; s++) {
          this.addPoisonStack(target, pDmg, pDur);
        }
      }

      if (skillDef.addBurnStacks) {
        const bDmg = skillDef.burnDmgPerSec || B.STATUS.burnBaseDmgPerStack;
        const bDur = skillDef.burnDuration || B.STATUS.burnDuration;
        for (let s = 0; s < skillDef.addBurnStacks; s++) {
          this.addBurnStack(target, bDmg, bDur);
        }
      }

      if (skillDef.addFrostStacks) {
        this.addFrostStacks(target, skillDef.addFrostStacks);
      }

      if (skillDef.slowPct && skillDef.slowDuration) {
        target.slowPct = Math.max(target.slowPct || 0, skillDef.slowPct);
        target.slowTimer = Math.max(target.slowTimer || 0, skillDef.slowDuration);
      }

      if (skillDef.rootDuration) {
        target.rootTimer = Math.max(target.rootTimer || 0, skillDef.rootDuration);
      }

      if (skillDef.stunDuration) {
        const stunDur = target.isBoss ? skillDef.stunDuration * 0.65 : skillDef.stunDuration;
        target.stunTimer = Math.max(target.stunTimer || 0, stunDur);
      }

      const isKnockbackImmune =
        (target.dashState && target.dashState.skillDef?.knockbackImmune) || target.leapState || target.isBoss;
      if (!isKnockbackImmune) {
        if (skillDef.knockbackDist) {
          target.x += Math.sin(hitYaw) * skillDef.knockbackDist;
          target.z += Math.cos(hitYaw) * skillDef.knockbackDist;
          this.clampToWorldBounds(target);
        } else if (skillDef.sideKnockbackDist && attacker) {
          const sideSign =
            (target.x - attacker.x) * Math.cos(hitYaw) - (target.z - attacker.z) * Math.sin(hitYaw) >= 0 ? 1 : -1;
          const perpYaw = hitYaw + sideSign * (Math.PI * 0.5);
          target.x += Math.sin(perpYaw) * skillDef.sideKnockbackDist;
          target.z += Math.cos(perpYaw) * skillDef.sideKnockbackDist;
          this.clampToWorldBounds(target);
        }
      }

      if (target.isPlayer && target.hp <= 0) {
        this.handlePlayerDeath(attacker ? `Bị ${attacker.name} hạ gục` : "Tử trận");
      }
    }

    addPoisonStack(target, dmgPerSec, duration) {
      if (!target.poisonStacks) target.poisonStacks = [];
      const maxS = B.STATUS.poisonMaxStacks || 3;
      if (target.poisonStacks.length < maxS) {
        target.poisonStacks.push({ dmgPerSec, remaining: duration });
      } else {
        target.poisonStacks.sort((a, b) => a.remaining - b.remaining);
        target.poisonStacks[0] = {
          dmgPerSec: Math.max(target.poisonStacks[0].dmgPerSec, dmgPerSec),
          remaining: duration,
        };
      }
    }

    addBurnStack(target, dmgPerSec, duration) {
      if (!target.burnStacks) target.burnStacks = [];
      const maxS = B.STATUS.burnMaxStacks || 3;
      if (target.burnStacks.length < maxS) {
        target.burnStacks.push({ dmgPerSec, remaining: duration });
      } else {
        target.burnStacks.sort((a, b) => a.remaining - b.remaining);
        target.burnStacks[0] = {
          dmgPerSec: Math.max(target.burnStacks[0].dmgPerSec, dmgPerSec),
          remaining: duration,
        };
      }
    }

    addFrostStacks(target, count = 1) {
      if (!target.frostStacks) target.frostStacks = [];
      for (let i = 0; i < count; i++) {
        target.frostStacks.push({ remaining: B.STATUS.frostDuration || 3.5 });
      }
      if (target.frostStacks.length >= (B.STATUS.frostFreezeStacks || 3)) {
        target.frostStacks = [];
        const freezeDur = target.isBoss ? 0.75 : (B.STATUS.frostFreezeStunDuration || 1.15);
        target.stunTimer = Math.max(target.stunTimer || 0, freezeDur);
        this.particles.push({
          x: target.x,
          y: (target.y || 0) + 1.0,
          z: target.z,
          color: "#7dd3fc",
          radius: 2.5,
          life: 0.4,
          maxLife: 0.4,
        });
      } else {
        const chillPct = target.frostStacks.length * (B.STATUS.frostSlowPerStack || 18);
        target.slowPct = Math.max(target.slowPct || 0, chillPct);
        target.slowTimer = Math.max(target.slowTimer || 0, B.STATUS.frostDuration || 3.5);
      }
    }

    spawnGroundZone(caster, x, z, skillDef) {
      const zoneType = skillDef.zoneType || "poison";
      this.groundZones.push({
        caster,
        zoneType,
        x,
        y: this.world.getTerrainHeight(x, z),
        z,
        radius: skillDef.zoneRadius || 3.2,
        remaining: skillDef.zoneDuration || 4.0,
        tickInterval: skillDef.zoneTickInterval || 0.5,
        tickAcc: 0,
        tickDamage: skillDef.zoneTickDamage || 6.5,
        slowPct: skillDef.zoneSlowPct || (zoneType === "fire" ? 15 : 25),
        slowDuration: skillDef.zoneSlowDuration || 1.2,
      });
    }

    spawnPoisonGroundZone(caster, x, z, skillDef) {
      this.spawnGroundZone(caster, x, z, skillDef);
    }

    // =========================================================================
    // STEP 2: CONTROLLED AI ECOSYSTEM, TERRITORY LEASH & MULTI-SKILL BOSS AI
    // =========================================================================

    selectEnemySpecial(c, distance) {
      const ids = c.isBoss
        ? c.bossSkillPool || B.BOSS_SKILLS[c.speciesId] || [c.specialSkillId, "boss_stomp"]
        : [c.specialSkillId, c.secondarySkillId].filter(Boolean);

      let fallback = null;
      for (const id of ids) {
        const sk = B.SKILLS[id];
        if (!sk) continue;
        if ((sk.shape === "dash_capsule" || sk.shape === "leap_slam") && c.rootTimer > 0) continue;
        const reach =
          sk.maxDist ??
          sk.maxRange ??
          sk.range ??
          sk.dashDistance ??
          sk.baseRange ??
          sk.radius ??
          sk.triggerRadius;
        if (reach == null || distance < (sk.minDist || 0) || distance > reach) continue;
        if (sk.id !== c.lastSpecialId) return sk;
        fallback = sk;
      }
      return fallback;
    }

    boostAIPatienceOnCombat(c) {
      const cap = c.patienceMax * B.AI_PURSUIT.patienceMaxCapMult;
      c.patience = Math.min(cap, c.patience + B.AI_PURSUIT.patienceHitBonus);
    }

    onAICreatureDamagedByPlayer(c) {
      if (!c || c.hp <= 0 || c.isKin) return;
      c.provokedByPlayer = true;

      if (!c.isBoss && c.hp / c.maxHp < B.AI_PURSUIT.lowHpFleeThreshold) {
        c.aiState = "flee";
        c.stateTimer = B.AI_PURSUIT.fleeDuration;
        return;
      }

      if (c.aiState === "recover") {
        c.aiState = "chase";
        c.patience = c.patienceMax * B.AI_PURSUIT.recoverHitPatienceRatio;
        c.chaseOrigin = c.homeAnchor ? { ...c.homeAnchor } : { x: c.x, z: c.z };
      } else if (c.aiState === "chase") {
        this.boostAIPatienceOnCombat(c);
      } else if (c.diet === "omnivore" || c.diet === "carnivore" || c.diet === "apex") {
        c.aiState = "alert";
        c.stateTimer = B.AI_PURSUIT.alertDuration;
        c.patience = c.patienceMax;
        c.chaseOrigin = c.homeAnchor ? { ...c.homeAnchor } : { x: c.x, z: c.z };
      }
    }

    enterAIDisengage(c) {
      c.aiState = "disengage";
      c.stateTimer = 2.2;
      c.provokedByPlayer = false;
      if (c.homeAnchor) {
        c.chaseOrigin = { ...c.homeAnchor };
        // Thủ lĩnh rút về tổ được hồi nhẹ 12% máu để tránh bị rỉa từ ngoài ranh giới tổ
        if (c.isBoss) {
          c.hp = Math.min(c.maxHp, c.hp + Math.round(c.maxHp * 0.12));
        }
      }
    }

    updateAIEcosystem(dt, playerMetrics) {
      const now = this.simTime;
      const P = B.AI_PURSUIT;
      const power = this.evo.getPowerAssessment();

      if (now >= this.nextRoamerAt) {
        this.nextRoamerAt = now + B.FAUNA.respawnInterval;
        const roamers = this.creatures.filter((c) => c.isRoamer);
        if (this.creatures.length < B.FAUNA.populationCap && roamers.length < B.FAUNA.roamingTarget) {
          const counts = new Map();
          for (const c of roamers) counts.set(c.speciesId, (counts.get(c.speciesId) || 0) + 1);
          const enabled = window.AI_SPECIES_TEMPLATES.filter(
            (t) => t.enabled !== false && (t.minThreatTier || 1) <= power.threatTier
          );
          if (enabled.length) {
            const underCap = enabled.filter((t) => (counts.get(t.speciesId) || 0) < B.FAUNA.maxPerSpecies);
            const pool = underCap.length ? underCap : enabled;
            const least = Math.min(...pool.map((t) => counts.get(t.speciesId) || 0));
            const missing = pool.filter((t) => (counts.get(t.speciesId) || 0) === least);
            if (missing.length) {
              this.spawnRoamer(missing[Math.floor(this.world.rng() * missing.length)], B.FAUNA.respawnPlayerDistance);
            }
          }
        }
      }

      this.scaleEnemyStats();

      for (let i = this.creatures.length - 1; i >= 0; i--) {
        const c = this.creatures[i];
        if (!c) continue;

        if (c.isKin) {
          const nest = this.world.nests.find((n) => n.id === c.nestId);
          if (nest) {
            const d = Math.hypot(c.x - nest.x, c.z - nest.z);
            if (d > 8.5) {
              c.x += ((nest.x - c.x) / d) * Math.min(d - 8.5, dt * c.speed);
              c.z += ((nest.z - c.z) / d) * Math.min(d - 8.5, dt * c.speed);
            }
          }
          c.y = this.world.getTerrainHeight(c.x, c.z);
          c.animName = "Idle";
          c.animFrame = (c.animFrame + dt * 8) % 12;
          continue;
        }

        this.updateEntityStatusAndDash(c, dt);
        if (c.hp <= 0) continue;

        if (c.attackCd > 0) c.attackCd = Math.max(0, c.attackCd - dt);
        if (c.specialSkillCd > 0) c.specialSkillCd = Math.max(0, c.specialSkillCd - dt);
        if (c.actionLockTimer > 0) c.actionLockTimer = Math.max(0, c.actionLockTimer - dt);

        if (c.stunTimer > 0) {
          c.animName = "Hurt";
          continue;
        }
        if (c.dashState || c.leapState) {
          continue;
        }

        if (
          !c.isBoss &&
          c.hp / c.maxHp < P.lowHpFleeThreshold &&
          c.aiState !== "flee" &&
          c.aiState !== "recover"
        ) {
          c.aiState = "flee";
          c.stateTimer = P.fleeDuration;
        }

        const distToPlayer = Math.hypot(this.player.x - c.x, this.player.z - c.z);
        const slowMult = c.slowTimer > 0 ? Math.max(0.25, 1 - (c.slowPct || 0) / 100) : 1.0;
        const canMove = c.rootTimer <= 0 && c.actionLockTimer <= 0;

        if (c.aiState !== "chase") {
          c.chaseStamina = Math.min(c.chaseStaminaMax, c.chaseStamina + P.staminaRegenPerSec * dt);
        }

        if (c.aiState === "alert") {
          c.facingYaw = Math.atan2(this.player.x - c.x, this.player.z - c.z);
          c.animName = "Idle";
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            c.aiState = "chase";
            c.chaseOrigin = c.homeAnchor ? { ...c.homeAnchor } : { x: c.x, z: c.z };
            if (c.patience <= 0) c.patience = c.patienceMax;
          }
        } else if (c.aiState === "panting") {
          c.animName = "Idle";
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            this.enterAIDisengage(c);
          }
        } else if (c.aiState === "disengage") {
          c.stateTimer -= dt;
          const anchor = c.homeAnchor || c.chaseOrigin;
          const dx = anchor.x - c.x;
          const dz = anchor.z - c.z;
          const d = Math.hypot(dx, dz);
          if (d > 2.0 && canMove) {
            const spd = c.speed * (c.homeAnchor ? 1.05 : P.wanderSpeedMult) * slowMult;
            c.x += (dx / d) * spd * dt;
            c.z += (dz / d) * spd * dt;
            c.facingYaw = Math.atan2(dx, dz);
            c.animName = "Walk";
          }
          if (c.stateTimer <= 0 || d <= 2.2) {
            c.aiState = "recover";
            c.stateTimer = c.isBoss ? 6.0 : P.recoverDuration;
          }
        } else if (c.aiState === "recover") {
          c.stateTimer -= dt;
          this.stepAIWanderOrForage(c, dt, slowMult, canMove, false);
          if (c.stateTimer <= 0) {
            c.aiState = "wander";
            c.patience = c.patienceMax;
          }
        } else if (c.aiState === "flee") {
          c.stateTimer -= dt;
          const awayYaw = Math.atan2(c.x - this.player.x, c.z - this.player.z);
          if (canMove) {
            const spd = c.speed * P.fleeSpeedMult * slowMult;
            c.x += Math.sin(awayYaw) * spd * dt;
            c.z += Math.cos(awayYaw) * spd * dt;
            this.clampToWorldBounds(c);
            c.facingYaw = awayYaw;
            c.animName = "Walk";
          }
          if (c.stateTimer <= 0) {
            c.aiState = "recover";
            c.stateTimer = P.recoverDuration;
          }
        } else if (c.aiState === "chase") {
          c.patience -= c.isBoss ? dt * 0.65 : dt;
          c.chaseStamina -= (c.isBoss ? P.staminaDrainPerSec * 0.65 : P.staminaDrainPerSec) * dt;

          const anchor = c.homeAnchor || c.chaseOrigin;
          const maxLeash = c.homeAnchor ? B.FAUNA.nestMaxLeashRadius : P.maxChaseDistanceFromOrigin;
          const distFromOrigin = Math.hypot(c.x - anchor.x, c.z - anchor.z);
          const lostByFlight = !c.isFlier && !c.isBoss && this.player.flightAltitude >= P.ignoreFlightAltitude;

          if (c.chaseStamina <= 0) {
            c.chaseStamina = 0;
            c.aiState = "panting";
            c.stateTimer = c.isBoss ? 1.6 : P.pantDuration;
          } else if (
            c.patience <= 0 ||
            distToPlayer > P.loseTrackRadius ||
            distFromOrigin > maxLeash ||
            lostByFlight
          ) {
            this.enterAIDisengage(c);
          } else {
            c.facingYaw = Math.atan2(this.player.x - c.x, this.player.z - c.z);
            const enraged = c.isBoss && c.hp <= c.maxHp * B.FAUNA.bossEnrageThreshold;

            const special =
              c.specialSkillCd <= 0 && c.actionLockTimer <= 0
                ? this.selectEnemySpecial(c, distToPlayer)
                : null;
            if (special) {
              c.specialSkillCd = special.cooldown * (enraged ? B.FAUNA.bossEnrageCdMult : 1);
              this.queueSkillWithWindup(c, special, c.atk, c.scale);
              c.lastSpecialId = special.id;
            } else {
              const meleeSk = B.SKILLS.enemy_melee_cone;
              const meleeRange = meleeSk.baseRange + c.scale * 0.65;
              if (distToPlayer <= meleeRange && c.attackCd <= 0 && c.actionLockTimer <= 0) {
                c.attackCd = meleeSk.cooldown * (enraged ? 0.8 : 1);
                this.queueSkillWithWindup(c, meleeSk, c.atk, c.scale);
              } else if (distToPlayer > meleeRange * 0.8 && canMove) {
                const enrageSpd = enraged ? B.FAUNA.bossEnrageSpeedMult : 1.0;
                const spd = c.speed * P.chaseSpeedMult * enrageSpd * slowMult;
                const dx = this.player.x - c.x;
                const dz = this.player.z - c.z;
                c.x += (dx / distToPlayer) * spd * dt;
                c.z += (dz / distToPlayer) * spd * dt;
                this.clampToWorldBounds(c);
                c.animName = "Walk";
              } else if (c.actionLockTimer <= 0) {
                c.animName = "Idle";
              }
            }
          }
        } else {
          // 'wander' or 'forage'
          const aggroR = c.homeAnchor ? Math.min(P.aggroRadius, 18.5) : P.aggroRadius;
          if (
            (c.diet === "carnivore" || c.diet === "apex") &&
            distToPlayer <= aggroR &&
            (c.isFlier || c.isBoss || this.player.flightAltitude < P.ignoreFlightAltitude)
          ) {
            c.aiState = "alert";
            c.stateTimer = P.alertDuration;
            c.patience = c.patienceMax;
            c.chaseOrigin = c.homeAnchor ? { ...c.homeAnchor } : { x: c.x, z: c.z };
          } else if (c.diet === "herbivore" && distToPlayer < 13 && playerMetrics.bodyScale >= c.scale) {
            c.aiState = "flee";
            c.stateTimer = 4.0;
          } else {
            this.stepAIWanderOrForage(c, dt, slowMult, canMove, !c.homeAnchor);
          }
        }

        c.y = this.world.getTerrainHeight(c.x, c.z);

        const clip = this.animator.getClip(c.animName, "down", c.rigSpeciesId);
        c.animTimer += dt;
        const step = 1 / Math.max(8, clip.fps);
        if (c.animTimer >= step) {
          c.animTimer -= step;
          if (clip.loop) {
            c.animFrame = (c.animFrame + 1) % clip.frames;
          } else {
            c.animFrame = Math.min(clip.frames - 1, c.animFrame + 1);
          }
        }
      }
    }

    stepAIWanderOrForage(c, dt, slowMult, canMove, allowForage) {
      const now = this.simTime;
      c.aiTimer -= dt;

      // Dây xích lãnh thổ tổ: Boss và cư dân canh tổ chỉ đi tuần tra quanh homeAnchor (không dồn cục khắp map!)
      if (c.homeAnchor) {
        if (c.aiTimer <= 0 || !c.targetPos) {
          c.aiTimer = 2.4 + Math.random() * 2.4;
          const a = Math.random() * Math.PI * 2;
          const r = 3.0 + Math.random() * (B.FAUNA.nestPatrolRadius - 3.0);
          c.targetPos = {
            x: c.homeAnchor.x + Math.sin(a) * r,
            z: c.homeAnchor.z + Math.cos(a) * r,
          };
          this.clampToWorldBounds(c.targetPos);
        }
      } else if (c.aiTimer <= 0 || !c.targetPos) {
        c.aiTimer = 2.2 + Math.random() * 2.8;
        let nearestFood = null;
        let bestDist = 20;
        if (allowForage) {
          for (const f of this.world.foods) {
            if (f.depletedUntil > now) continue;
            const d = Math.hypot(f.x - c.x, f.z - c.z);
            if (d < bestDist) {
              bestDist = d;
              nearestFood = f;
            }
          }
        }
        if (nearestFood) {
          c.aiState = c.aiState === "recover" ? "recover" : "forage";
          c.targetPos = { x: nearestFood.x, z: nearestFood.z, foodRef: nearestFood };
        } else {
          if (c.aiState !== "recover") c.aiState = "wander";
          const a = Math.random() * Math.PI * 2;
          c.targetPos = { x: c.x + Math.sin(a) * 15, z: c.z + Math.cos(a) * 15 };
          this.clampToWorldBounds(c.targetPos);
        }
      }

      let dx = c.targetPos.x - c.x;
      let dz = c.targetPos.z - c.z;
      const dist = Math.hypot(dx, dz);

      // Lực tách đàn nhẹ cho quái lang thang để không đứng chồng khít lên nhau
      if (!c.homeAnchor && canMove) {
        for (const other of this.creatures) {
          if (other === c || other.isKin) continue;
          const odx = c.x - other.x;
          const odz = c.z - other.z;
          const od = Math.hypot(odx, odz);
          if (od > 0.01 && od < 4.2) {
            dx += (odx / od) * 2.2;
            dz += (odz / od) * 2.2;
          }
        }
      }

      const moveLen = Math.hypot(dx, dz);
      if (dist > 1.6 && moveLen > 0.01 && canMove) {
        const spd = c.speed * B.AI_PURSUIT.wanderSpeedMult * slowMult;
        c.x += (dx / moveLen) * spd * dt;
        c.z += (dz / moveLen) * spd * dt;
        this.clampToWorldBounds(c);
        c.facingYaw = Math.atan2(dx, dz);
        c.animName = "Walk";
      } else {
        c.animName = "Idle";
        if (c.targetPos?.foodRef && c.targetPos.foodRef.depletedUntil <= now) {
          c.targetPos.foodRef.depletedUntil = now + 24;
          c.hp = Math.min(c.maxHp, c.hp + 14);
          c.targetPos = null;
        }
      }
    }

    updateEntityStatusAndDash(ent, dt) {
      if (ent.slowTimer > 0) {
        ent.slowTimer = Math.max(0, ent.slowTimer - dt);
        if (ent.slowTimer <= 0) ent.slowPct = 0;
      }
      if (ent.rootTimer > 0) ent.rootTimer = Math.max(0, ent.rootTimer - dt);
      if (ent.stunTimer > 0) ent.stunTimer = Math.max(0, ent.stunTimer - dt);
      if (ent.overchargeTimer > 0) ent.overchargeTimer = Math.max(0, ent.overchargeTimer - dt);

      if (ent.shieldTimer > 0) {
        ent.shieldTimer = Math.max(0, ent.shieldTimer - dt);
        if (ent.shieldTimer <= 0) ent.shieldHp = 0;
      }

      // Frost stack decay
      if (ent.frostStacks && ent.frostStacks.length > 0) {
        for (let i = ent.frostStacks.length - 1; i >= 0; i--) {
          ent.frostStacks[i].remaining -= dt;
          if (ent.frostStacks[i].remaining <= 0) ent.frostStacks.splice(i, 1);
        }
      }

      // Passive Player Regeneration (`cellular_regen`) & Auto Cryo Shield (`cryo_ward`)
      if (ent.isPlayer && !ent.isDead) {
        const passives = this.evo.getPassiveBonuses();
        const safeSec = this.simTime - (ent.lastDamagedAt || -999);
        if (passives.outOfCombatRegenPctPerSec > 0 && safeSec >= 4.0 && ent.hp < ent.maxHp) {
          ent.hp = Math.min(ent.maxHp, ent.hp + (ent.maxHp * passives.outOfCombatRegenPctPerSec * dt) / 100);
        }
        if (passives.autoCryoShieldPct > 0 && safeSec >= 12.0 && ent.shieldHp <= 0) {
          ent.shieldHp = Math.round((ent.maxHp * passives.autoCryoShieldPct) / 100);
          ent.shieldTimer = 999;
        }
      }

      // 1. Poison Stacks tick every 0.5s
      if (ent.poisonStacks && ent.poisonStacks.length > 0) {
        for (let i = ent.poisonStacks.length - 1; i >= 0; i--) {
          ent.poisonStacks[i].remaining -= dt;
          if (ent.poisonStacks[i].remaining <= 0) ent.poisonStacks.splice(i, 1);
        }
        ent.poisonTickAcc = (ent.poisonTickAcc || 0) + dt;
        const tickInt = B.STATUS.poisonTickInterval || 0.5;
        if (ent.poisonTickAcc >= tickInt && ent.poisonStacks.length > 0) {
          ent.poisonTickAcc -= tickInt;
          const totalDps = ent.poisonStacks.reduce((s, st) => s + st.dmgPerSec, 0);
          const tickDmg = totalDps * tickInt;

          if (ent.isPlayer) {
            const passives = this.evo.getPassiveBonuses();
            const resistMult = Math.max(0, 1 - passives.poisonResistPct / 100);
            const unshielded = this.absorbDamageWithShield(ent, tickDmg * resistMult);
            ent.hp -= unshielded;
            if (ent.hp <= 0) {
              this.handlePlayerDeath("Trúng nọc độc");
              return;
            }
          } else {
            this.damageAICreature(ent, tickDmg);
            const passives = this.evo.getPassiveBonuses();
            if (passives.venomChainTargets > 0) {
              let jumped = 0;
              for (const other of this.creatures) {
                if (other !== ent && !other.isKin && other.hp > 0 && (!other.poisonStacks || other.poisonStacks.length === 0)) {
                  if (Math.hypot(other.x - ent.x, other.z - ent.z) <= 6.0) {
                    this.addPoisonStack(other, ent.poisonStacks[0].dmgPerSec, 2.5);
                    jumped++;
                    if (jumped >= passives.venomChainTargets) break;
                  }
                }
              }
            }
          }
        }
      } else {
        ent.poisonTickAcc = 0;
      }

      // 2. Burn Stacks (Thiêu Đốt) tick every 0.5s
      if (ent.burnStacks && ent.burnStacks.length > 0) {
        for (let i = ent.burnStacks.length - 1; i >= 0; i--) {
          ent.burnStacks[i].remaining -= dt;
          if (ent.burnStacks[i].remaining <= 0) ent.burnStacks.splice(i, 1);
        }
        ent.burnTickAcc = (ent.burnTickAcc || 0) + dt;
        const tickInt = B.STATUS.burnTickInterval || 0.5;
        if (ent.burnTickAcc >= tickInt && ent.burnStacks.length > 0) {
          ent.burnTickAcc -= tickInt;
          const totalDps = ent.burnStacks.reduce((s, st) => s + st.dmgPerSec, 0);
          const tickDmg = totalDps * tickInt;
          if (ent.isPlayer) {
            const passives = this.evo.getPassiveBonuses();
            const resistMult = Math.max(0, 1 - passives.fireResistPct / 100);
            const unshielded = this.absorbDamageWithShield(ent, tickDmg * resistMult);
            ent.hp -= unshielded;
            if (ent.hp <= 0) {
              this.handlePlayerDeath("Thiêu đốt bởi Lửa Dung Nham");
              return;
            }
          } else {
            this.damageAICreature(ent, tickDmg);
          }
        }
      } else {
        ent.burnTickAcc = 0;
      }

      // 3. Parabolic Leap Slam (`leap_slam` — Ếch Nhảy Núi Lửa)
      if (ent.leapState) {
        const ls = ent.leapState;
        ls.elapsed += dt;
        const t = Math.min(1, ls.elapsed / ls.duration);
        ent.x = ls.startX + (ls.endX - ls.startX) * t;
        ent.z = ls.startZ + (ls.endZ - ls.startZ) * t;
        ent.y = this.world.getTerrainHeight(ent.x, ent.z);
        ent.flightAltitude = 4 * ls.arcHeight * t * (1 - t);

        if (t >= 1) {
          ent.flightAltitude = ent.isFlier ? 2.6 : 0;
          ent.leapState = null;
          const expR = ls.skillDef.explosionRadius || 4.0;
          const targets = ent.isPlayer ? this.creatures.slice() : [this.player];
          for (const target of targets) {
            if (!target || target.isDead || target.hp <= 0) continue;
            if (CS.hitCircle({ x: ent.x, z: ent.z }, expR, target, (target.scale || 1) * 0.65)) {
              this.applyHitToTarget(ent, target, ls.dmg, ls.skillDef, Math.atan2(target.x - ent.x, target.z - ent.z));
            }
          }
          if (ls.skillDef.zoneRadius) {
            this.spawnGroundZone(ent, ent.x, ent.z, ls.skillDef);
          }
          this.particles.push({
            x: ent.x,
            y: ent.y + 0.6,
            z: ent.z,
            color: "#f97316",
            radius: expR,
            life: 0.45,
            maxLife: 0.45,
          });
        }
        return;
      }

      // 4. True Multi-Frame Dash (`hitCapsule`)
      if (ent.dashState) {
        const ds = ent.dashState;
        const stepDt = Math.min(dt, ds.remaining);
        const p0 = { x: ent.x, z: ent.z };
        const p1 = {
          x: ent.x + ds.vx * stepDt,
          z: ent.z + ds.vz * stepDt,
        };
        this.clampToWorldBounds(p1);
        ent.x = p1.x;
        ent.z = p1.z;
        ent.y = this.world.getTerrainHeight(ent.x, ent.z);

        const targets = ent.isPlayer ? this.creatures.slice() : [this.player];
        for (const t of targets) {
          if (!t || t.isDead || t.hp <= 0 || ds.hitSet.has(t.id)) continue;
          const tRad = (t.scale || 1.0) * 0.65;
          if (CS.hitCapsule(p0, p1, ds.capsuleWidth, t, tRad)) {
            ds.hitSet.add(t.id);
            this.applyHitToTarget(ent, t, ds.dmg, ds.skillDef, ds.yaw);
          }
        }

        ds.remaining -= dt;
        if (ds.remaining <= 0) {
          ent.dashState = null;
        }
      }
    }

    damageAICreature(c, amount) {
      if (!c || c.hp <= 0 || c.isKin) return;
      c.hp -= amount;
      if (c.hp <= 0) {
        this.onKillAICreature(c);
      }
    }

    onKillAICreature(c) {
      const idx = this.creatures.indexOf(c);
      if (idx !== -1) this.creatures.splice(idx, 1);

      const weather = this.world.getCurrentWeather();
      const epMult = weather.id === "apex_migration" ? 1.3 : 1.0;
      const epGain = Math.round(c.epDrop * epMult);

      this.evo.currentLifeEP += epGain;
      for (const reward of this.missions.advance("kill", c.speciesId)) {
        this.pushToast(`🎯 ${reward}`, "#a3e635");
      }
      if (c.isBoss) {
        for (const reward of this.missions.advance("boss", "boss")) {
          this.pushToast(`👑 ${reward}`, "#fde047");
        }
      }
      this.renderMissionPanel();
      this.player.hunger = Math.min(this.player.maxHunger, this.player.hunger + 30);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 18);

      const cellSize = B.GROWTH.antiFarmCellSize || 22;
      const cellX = Math.floor(c.x / cellSize);
      const cellZ = Math.floor(c.z / cellSize);
      const sig = `hunt_${c.speciesId}_${cellX}_${cellZ}`;
      const geneRes = this.evo.addGeneSampleWithAntiFarm(c.geneDrop, sig, 1);

      let msg = `Hạ gục [${c.name}]: +${epGain} EP`;
      if (geneRes.antiFarmBlocked) {
        msg += ` | (Ô 22m này đã cạn mẫu gen ${c.name}!)`;
      } else if (geneRes.addedSamples > 0) {
        msg += ` | +1 ${geneRes.geneName} (${geneRes.totalForGene})`;
      }

      this.pushToast(msg, c.isBoss ? "#fde047" : "#34d399");
      this.evo.saveToStorage();
      this.syncPlayerStatsWithGrowth();
      this.scaleEnemyStats();
      this.updateAllUI();
    }

    checkFoodHarvest(radius = 2.8) {
      if (this.player.flightAltitude > 3.2) return;
      const now = this.simTime;
      for (const f of this.world.foods) {
        if (f.depletedUntil > now) continue;
        const dist = Math.hypot(f.x - this.player.x, f.z - this.player.z);
        if (dist <= radius) {
          f.depletedUntil = now + 28;
          this.evo.currentLifeEP += f.epReward;
          for (const reward of this.missions.advance("harvest", "food")) {
            this.pushToast(`🎯 ${reward}`, "#a3e635");
          }
          this.renderMissionPanel();
          this.player.hunger = Math.min(this.player.maxHunger, this.player.hunger + f.hungerRestore);
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 8);

          const cellSize = B.GROWTH.antiFarmCellSize || 22;
          const sig = `food_${f.geneKey}_${Math.floor(f.x / cellSize)}_${Math.floor(f.z / cellSize)}`;
          const geneRes = this.evo.addGeneSampleWithAntiFarm(f.geneKey, sig, 1);

          let msg = `Ăn [${f.name}]: +${f.epReward} EP`;
          if (geneRes.antiFarmBlocked) {
            msg += ` | Ô này đã cạn mẫu gen (Chống farm tại chỗ)!`;
          } else if (geneRes.addedSamples > 0) {
            msg += ` | +1 ${geneRes.geneName} (${geneRes.totalForGene})`;
          }

          this.pushToast(msg, f.color);
          this.evo.saveToStorage();
          this.syncPlayerStatsWithGrowth();
          this.scaleEnemyStats();
          this.updateAllUI();
          break;
        }
      }
    }

    syncPlayerStatsWithGrowth() {
      const m = this.evo.getGrowthMetrics();
      if (m.maxHp > this.player.maxHp) {
        const diff = m.maxHp - this.player.maxHp;
        this.player.maxHp = m.maxHp;
        this.player.hp = Math.min(m.maxHp, this.player.hp + diff);
      }
      this.player.maxStamina = m.maxStamina;
    }

    clampToWorldBounds(entity) {
      const maxR = this.world.WORLD_RADIUS - 4;
      const d = Math.hypot(entity.x, entity.z);
      if (d > maxR) {
        entity.x = (entity.x / d) * maxR;
        entity.z = (entity.z / d) * maxR;
      }
    }

    // =========================================================================
    // SINH SẢN & CHỌN CẤY MẪU PHÔI BỘ PHẬN SANG ĐỜI MỚI
    // =========================================================================

    openReproductionModal() {
      if (this.openMenu || this.player.isDead) return;
      const state = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);
      if (!state.canReproduce) {
        this.pushToast(`Chưa thể sinh sản: ${state.missingText}`, "#f59e0b");
        return;
      }
      const parts = window.HYBRID_PARTS;
      const unequippedBlueprints = this.evo.unlockedParts.filter((id) => this.evo.equippedParts[parts[id]?.group] !== id);
      this.selectedBreedImplant = unequippedBlueprints[0] || "";
      this.renderReproductionModal();
      this.setMenu("reproModal");
    }

    renderReproductionModal() {
      const body = document.getElementById("reproModalBody");
      const active = this.evo.equippedSkills.filter(Boolean).length;
      const parts = window.HYBRID_PARTS;
      const groupLabels = window.HYBRID_GROUP_LABELS || { Head: "Đầu", Body: "Thân", Wings: "Cánh", Tail: "Đuôi/Lõi" };
      const candidates = this.evo.unlockedParts.filter((id) => parts[id] && this.evo.equippedParts[parts[id].group] !== id);

      const currentSummary = Object.entries(this.evo.equippedParts)
        .map(([g, id]) => `${groupLabels[g] || g}: <strong>${id && parts[id] ? parts[id].icon + " " + parts[id].name : "Nguyên thuỷ"}</strong>`)
        .join(" • ");

      body.innerHTML = `<div class="info-box">
        <h4>🪺 Sinh Sản & Cấy Ghép Bộ Phận Cho Thế Hệ #${this.evo.generation + 1}</h4>
        <p style="font-size:12px; color:#cbd5e1; line-height:1.5;">
          • <strong>Cơ thể hiện tại:</strong> ${currentSummary}<br/>
          • <strong>Quy tắc tiến hoá:</strong> Hoàn thành nhiệm vụ chỉ thu <em>Mẫu Phôi</em>. Phải chọn cấy tại bước Sinh Sản này thì bộ phận mới gắn lên đời con và mở khóa kỹ năng tương ứng trong <strong>Hồ sơ [C]</strong>!<br/>
          • Thế hệ mới sinh ra tại Seed mới, EP về 0, nhận thêm <strong>+3,5% HP & ATK vĩnh viễn</strong> (tích lũy tối đa +50%).
        </p>

        <h4 style="margin-top:12px;">Chọn 1 Mẫu Phôi Bộ Phận để Cấy cho Đời Con (${candidates.length} mẫu khả dụng)</h4>
        <div class="implant-grid">
          <div class="implant-card ${this.selectedBreedImplant === "" ? "selected" : ""}" data-implant-pick="">
            <div style="font-weight:800; color:#e2e8f0; margin-bottom:4px;">🧬 Giữ Nguyên Bộ Phận Hiện Tại</div>
            <div style="font-size:11px; color:#94a3b8;">Không thay đổi các bộ phận đang cấy; chỉ tăng thưởng chỉ số thế hệ mới.</div>
          </div>
          ${candidates
            .map((id) => {
              const part = parts[id];
              const current = this.evo.equippedParts[part.group] ? parts[this.evo.equippedParts[part.group]] : null;
              const skillNames = part.skills.map((sk) => `${B.SKILLS[sk]?.icon || ""} ${B.SKILLS[sk]?.name || sk}`).join(", ");
              const sb = part.statBonus || {};
              const statLine = [
                sb.hp ? `+${sb.hp} HP` : "",
                sb.atk ? `+${sb.atk} ATK` : "",
                sb.speed ? `${sb.speed > 0 ? "+" : ""}${sb.speed} Tốc chạy` : "",
              ].filter(Boolean).join(" · ");
              return `<div class="implant-card ${part.isElemental ? "elemental" : ""} ${this.selectedBreedImplant === id ? "selected" : ""}" data-implant-pick="${id}">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                  <strong style="color:#5eead4; font-size:13px;">${part.icon} ${part.name}</strong>
                  <span class="badge-status badge-blueprint">${groupLabels[part.group] || part.group}</span>
                </div>
                <div style="font-size:11px; color:#fde68a; margin-bottom:3px;">${current ? `Thay thế: ${current.name}` : "Cấy vào khe trống"} ${statLine ? `• ${statLine}` : ""}</div>
                <div style="font-size:11px; color:#cbd5e1;">Mở kỹ năng: <strong>${skillNames}</strong></div>
                ${part.basicEffectName ? `<div style="font-size:10.5px; color:#bef264; margin-top:2px;">Đánh thường: ${part.basicEffectName}</div>` : ""}
              </div>`;
            })
            .join("")}
        </div>

        <p style="font-size:11.5px; color:#cbd5e1;">
          ${
            active >= 2
              ? `✅ Đang gắn ${active} kỹ năng chủ động: Hình dạng và trọn bộ ${active} kỹ năng của đời bố mẹ sẽ được lưu thành Tổ Giống Lai đối thủ ở các đời sau!`
              : `ℹ️ Đang gắn ${active}/2 kỹ năng chủ động: Vẫn sinh sản bình thường nhưng đời bố mẹ chưa lưu thành Tổ Giống Lai mới.`
          }
        </p>

        <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:10px;">
          <button id="btnConfirmHybridBreed" class="ui-btn btn-reproduce" style="padding:9px 18px; font-size:13px;">
            🪺 Xác Nhận Sinh Sản & Cấy Bộ Phận
          </button>
        </div>
      </div>`;

      body.querySelectorAll("[data-implant-pick]").forEach((card) => {
        card.addEventListener("click", () => {
          this.selectedBreedImplant = card.dataset.implantPick || "";
          this.renderReproductionModal();
        });
      });

      document.getElementById("btnConfirmHybridBreed").addEventListener("click", () => {
        const state = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);
        if (!state.canReproduce) {
          this.setMenu(null);
          this.pushToast(`Chưa thể sinh sản: ${state.missingText}`);
          return;
        }
        if (this.openMenu !== "reproModal") return;
        const implantId = this.selectedBreedImplant || null;
        const result = this.evo.breedHybrid(implantId);
        if (!result) {
          this.renderReproductionModal();
          return;
        }
        this.setMenu(null);
        this.world.initWithSeed(result.newSeed);
        this.initPlayerState();
        this.spawnAIFauna();
        this.missions = new window.HybridMissions(this.evo);
        this.updateAllUI();
        this.renderMissionPanel();
        this.pushToast(
          `Thế hệ #${result.generation}: ${
            result.implantedPartName ? `Đã cấy [${result.implantedPartName}] — mở Hồ sơ [C] để gắn kỹ năng mới!` : "Giữ bộ phận cũ."
          } Chỉ số sinh sản +${result.newBonus}%.`,
          "#2dd4bf"
        );
      });
    }

    handlePlayerDeath(causeText) {
      if (this.player.isDead) return;
      this.player.isDead = true;
      this.player.animName = "Die";
      this.player.animFrame = 0;

      const res = this.evo.triggerDeathTransition();
      this.missions = new window.HybridMissions(this.evo);
      this.renderMissionPanel();
      this.pushToast(
        `Tử vong (${causeText})! Mất 20% EP (-${res.epLost} EP). Kế thừa 80% EP (${res.epInherited} EP), giữ toàn bộ bộ phận đã cấy và nhánh gen!`,
        "#f43f5e"
      );

      this.player.respawnAt = this.simTime + 1.05;
    }

    resetAllProgress() {
      localStorage.removeItem(this.evo.STORAGE_KEY);
      if (this.evo.LEGACY_KEY_V2) localStorage.removeItem(this.evo.LEGACY_KEY_V2);
      localStorage.removeItem(this.evo.LEGACY_KEY_V1);
      this.evo.resetToFreshLineage();
      this.world.initWithSeed(this.evo.currentSeed);
      this.initPlayerState();
      this.spawnAIFauna();
      this.missions = new window.HybridMissions(this.evo);
      this.updateAllUI();
      this.renderMissionPanel();
      this.pushToast("Đã khởi tạo lại toàn bộ dòng giống về Thế hệ #1!", "#38bdf8");
    }

    // =========================================================================
    // MAIN UPDATE LOOP
    // =========================================================================

    update(dt) {
      this.simTime += dt;
      this.missionUITimer += dt;
      if (this.missionUITimer >= 1) {
        this.missionUITimer = 0;
        if (this.missions.tick(Date.now())) this.pushToast('Nhiệm vụ hết hạn đã mất; nhận nhiệm vụ mới.', '#f59e0b');
        this.renderMissionPanel();
      }

      // Weather rotation
      this.world.weatherTimer += dt;
      if (this.world.weatherTimer >= this.world.weatherDuration) {
        this.world.weatherTimer = 0;
        this.world.weatherIndex = (this.world.weatherIndex + 1) % window.WEATHER_EVENTS.length;
        const w = this.world.getCurrentWeather();
        this.pushToast(`Biến cố sinh thái: ${w.name} — ${w.desc}`, "#c084fc");
        this.updateAllUI();
      }

      if (this.player.isDead) {
        if (this.simTime >= this.player.respawnAt) {
          this.world.initWithSeed(this.evo.currentSeed);
          this.initPlayerState();
          this.spawnAIFauna();
          this.updateAllUI();
          return;
        }
        this.player.animTimer += dt;
        if (this.player.animTimer > 0.08) {
          this.player.animTimer = 0;
          this.player.animFrame = Math.min(15, this.player.animFrame + 1);
        }
        return;
      }

      const metrics = this.evo.getGrowthMetrics();
      const passives = this.evo.getPassiveBonuses();
      const weather = this.world.getCurrentWeather();
      const biome = this.world.getBiomeData(this.player.x, this.player.z).dominant;

      // Update Player Status & True Dash
      this.updateEntityStatusAndDash(this.player, dt);
      if (this.player.isDead) return;

      // Cooldowns
      if (this.player.basicAttackCd > 0) this.player.basicAttackCd = Math.max(0, this.player.basicAttackCd - dt);
      if (this.player.actionLockTimer > 0) this.player.actionLockTimer = Math.max(0, this.player.actionLockTimer - dt);
      if (this.player.hurtFlashTimer > 0) this.player.hurtFlashTimer = Math.max(0, this.player.hurtFlashTimer - dt);

      for (const sk of Object.keys(this.player.skillCooldowns)) {
        if (this.player.skillCooldowns[sk] > 0) {
          this.player.skillCooldowns[sk] = Math.max(0, this.player.skillCooldowns[sk] - dt);
        }
      }

      // Camera rotation Q/E
      if (this.keys["q"] || this.keys["arrowleft"]) this.camera.yaw -= 1.8 * dt;
      if (this.keys["e"] || this.keys["arrowright"]) this.camera.yaw += 1.8 * dt;

      // Player Movement (blocked if stunned, rooted, leaping, or currently mid-dash)
      if (!this.player.dashState && !this.player.leapState && this.player.stunTimer <= 0 && this.player.rootTimer <= 0) {
        let inX = this.joystick.dx;
        let inY = -this.joystick.dy;
        if (this.keys["w"] || this.keys["arrowup"]) inY += 1;
        if (this.keys["s"] || this.keys["arrowdown"]) inY -= 1;
        if (this.keys["a"]) inX -= 1;
        if (this.keys["d"]) inX += 1;

        const inLen = Math.hypot(inX, inY);
        if (inLen > 1) {
          inX /= inLen;
          inY /= inLen;
        }

        const cosY = Math.cos(this.camera.yaw);
        const sinY = Math.sin(this.camera.yaw);
        const moveX = inX * cosY + inY * sinY;
        const moveZ = -inX * sinY + inY * cosY;

        const slowMult = this.player.slowTimer > 0 ? Math.max(0.25, 1 - (this.player.slowPct || 0) / 100) : 1.0;
        let speed = metrics.baseSpeed * slowMult;
        if (this.player.overchargeTimer > 0) speed *= 1.28;
        if (weather.id === "thermal_gale") speed *= 1.12;

        if (inLen > 0.08) {
          this.player.vx = moveX * speed;
          this.player.vz = moveZ * speed;
          this.player.facingYaw = Math.atan2(moveX, moveZ);

          const normal = this.world.getTerrainNormal(this.player.x, this.player.z);
          const slopePenalty = this.player.isFlying ? 1 : Math.max(0.55, 1 - Math.hypot(normal.slopeGradX, normal.slopeGradZ) * 0.25);

          this.player.x += this.player.vx * slopePenalty * dt;
          this.player.z += this.player.vz * slopePenalty * dt;
          this.clampToWorldBounds(this.player);

          if (this.player.actionLockTimer <= 0) {
            this.player.animName = this.player.isFlying ? "Fly" : "Walk";
          }
        } else {
          this.player.vx = 0;
          this.player.vz = 0;
          if (this.player.actionLockTimer <= 0) {
            this.player.animName = this.player.isFlying ? "Fly" : "Idle";
          }
        }
      }

      this.player.y = this.world.getTerrainHeight(this.player.x, this.player.z);
      const waterDepth = this.world.getWaterDepth(this.player.x, this.player.z);
      this.player.inWater = waterDepth > 0.05 && this.player.flightAltitude < 0.4;
      if (this.camlockEnabled && !this.player.dashState && !this.player.leapState) {
        this.player.facingYaw = this.camera.yaw;
      }

      if (this.player.isFlying) {
        const target = 6.5 * biome.windLift * weather.flightLiftMult;
        this.player.flightAltitude += (target - this.player.flightAltitude) * Math.min(1, 4 * dt);
        this.player.stamina = Math.max(0, this.player.stamina - 7.5 * (weather.id === "thermal_gale" ? 0.7 : 1) * dt);
        if (this.player.stamina === 0) this.player.isFlying = false;
      } else if (!this.player.leapState) {
        this.player.flightAltitude = Math.max(0, this.player.flightAltitude - 14 * dt);
        const regen = 14 * passives.staminaRegenMultiplier * weather.staminaMult * dt;
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + regen);
      }

      // Automatic food harvest when walking over food nodes
      this.checkFoodHarvest(2.6 + metrics.bodyScale * 0.8);

      // Hunger & Toxic Marsh hazard (reduced by `resist_toxin`)
      this.player.hunger = Math.max(0, this.player.hunger - 1.05 * passives.hungerDrainMultiplier * dt);
      if (this.player.hunger <= 0) {
        this.player.hp -= 3.2 * dt;
        if (this.player.hp <= 0) {
          this.handlePlayerDeath("Đói kiệt sức");
          return;
        }
      }

      if (biome.poisonHazard > 0 && this.player.flightAltitude < 2.2) {
        const resistMult = Math.max(0, 1 - passives.poisonResistPct / 100);
        const marshDmg = biome.poisonHazard * weather.poisonMult * resistMult * dt;
        this.player.hp -= marshDmg;
        if (this.player.hp <= 0) {
          this.handlePlayerDeath("Nhiễm độc Đầm Lầy");
          return;
        }
      }

      // 1. Update Windup Telegraphs
      for (let i = this.telegraphs.length - 1; i >= 0; i--) {
        const tg = this.telegraphs[i];
        const fixedGround = ["arc_projectile", "leap_slam", "meteor_barrage"].includes(tg.skillDef.shape);
        if (tg.caster && !tg.caster.isDead && !fixedGround) {
          tg.x = tg.caster.x;
          tg.z = tg.caster.z;
        }
        tg.remaining -= dt;
        if (tg.remaining <= 0) {
          this.telegraphs.splice(i, 1);
          this.executeTelegraphPayload(tg);
        }
      }

      // 2. Update Straight Projectiles (`linearProjectiles`)
      for (let i = this.linearProjectiles.length - 1; i >= 0; i--) {
        const p = this.linearProjectiles[i];
        const stepDist = Math.hypot(p.vx * dt, p.vz * dt);
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = this.world.getTerrainHeight(p.x, p.z) + 1.3;
        p.traveled += stepDist;

        let hitTarget = null;
        const pool = p.caster.isPlayer ? this.creatures : [this.player];
        for (const t of pool) {
          if (!t || t.isDead || t.hp <= 0 || (p.caster.isPlayer && t.isKin)) continue;
          const tRad = (t.scale || 1.0) * 0.65;
          if (CS.hitCircle(p, p.radius, t, tRad)) {
            hitTarget = t;
            break;
          }
        }

        if (hitTarget) {
          this.applyHitToTarget(p.caster, hitTarget, p.dmg, p.skillDef, Math.atan2(p.vx, p.vz));
          if (p.skillDef.zoneRadius) {
            this.spawnGroundZone(p.caster, p.x, p.z, p.skillDef);
          }
          this.linearProjectiles.splice(i, 1);
        } else if (p.traveled >= p.maxRange) {
          if (p.skillDef.zoneRadius) {
            this.spawnGroundZone(p.caster, p.x, p.z, p.skillDef);
          }
          this.linearProjectiles.splice(i, 1);
        }
      }

      // 3. Update Parabolic Arc Projectiles (`arcProjectiles` — Quăng Đá / Cầu Dung Nham / Mưa Thiên Thạch)
      for (let i = this.arcProjectiles.length - 1; i >= 0; i--) {
        const ap = this.arcProjectiles[i];
        if (ap.elapsed < 0) {
          ap.elapsed += dt;
          if (ap.elapsed < 0) continue;
        } else {
          ap.elapsed += dt;
        }
        const t = Math.min(1, ap.elapsed / ap.duration);
        ap.x = ap.startX + (ap.endX - ap.startX) * t;
        ap.z = ap.startZ + (ap.endZ - ap.startZ) * t;
        const baseY = ap.startY + (ap.endY - ap.startY) * t;
        ap.y = baseY + 4 * ap.arcHeight * t * (1 - t);

        if (t >= 1) {
          // Explode AoE at landing spot
          const pool = ap.caster.isPlayer ? this.creatures.slice() : [this.player];
          for (const target of pool) {
            if (!target || target.isDead || target.hp <= 0 || (ap.caster.isPlayer && target.isKin)) continue;
            const tRad = (target.scale || 1.0) * 0.65;
            if (CS.hitCircle({ x: ap.endX, z: ap.endZ }, ap.explosionRadius, target, tRad)) {
              this.applyHitToTarget(ap.caster, target, ap.dmg, ap.skillDef, 0);
            }
          }
          if (ap.skillDef && ap.skillDef.zoneRadius) {
            this.spawnGroundZone(ap.caster, ap.endX, ap.endZ, ap.skillDef);
          }
          this.particles.push({
            x: ap.endX,
            y: ap.endY + 0.5,
            z: ap.endZ,
            color: ap.skillDef?.particleColor || ap.color || "#d97706",
            radius: ap.explosionRadius,
            life: 0.45,
            maxLife: 0.45,
          });
          this.arcProjectiles.splice(i, 1);
        }
      }

      // 4. Update Ground Zones (`groundZones` — Vùng Độc / Thảm Dung Nham)
      for (let i = this.groundZones.length - 1; i >= 0; i--) {
        const gz = this.groundZones[i];
        gz.remaining -= dt;
        gz.tickAcc += dt;

        const pool = gz.caster.isPlayer ? this.creatures.slice() : [this.player];
        // Continuous slow while inside zone
        for (const t of pool) {
          if (!t || t.isDead || t.hp <= 0 || (gz.caster.isPlayer && t.isKin)) continue;
          if (CS.hitCircle(gz, gz.radius, t, (t.scale || 1.0) * 0.5)) {
            t.slowPct = Math.max(t.slowPct || 0, gz.slowPct);
            t.slowTimer = Math.max(t.slowTimer || 0, gz.slowDuration);
          }
        }

        if (gz.tickAcc >= gz.tickInterval) {
          gz.tickAcc -= gz.tickInterval;
          const isFire = gz.zoneType === "fire";
          for (const t of pool) {
            if (!t || t.isDead || t.hp <= 0 || (gz.caster.isPlayer && t.isKin)) continue;
            if (CS.hitCircle(gz, gz.radius, t, (t.scale || 1.0) * 0.5)) {
              if (t.isPlayer) {
                const resistPct = isFire ? passives.fireResistPct : passives.poisonResistPct;
                const resistMult = Math.max(0, 1 - (resistPct || 0) / 100);
                const dmgAfterShield = this.absorbDamageWithShield(t, gz.tickDamage * resistMult);
                t.hp -= dmgAfterShield;
                t.lastDamagedAt = this.simTime;
                if (isFire) {
                  this.addBurnStack(t, B.STATUS.burnBaseDmgPerStack, 3.0);
                }
                if (t.hp <= 0) {
                  this.handlePlayerDeath(isFire ? "Bị thiêu rụi trong Thảm Dung Nham" : "Trúng vùng độc");
                }
              } else {
                const dmgAfterShield = this.absorbDamageWithShield(t, gz.tickDamage);
                this.damageAICreature(t, dmgAfterShield);
                if (isFire) {
                  this.addBurnStack(t, B.STATUS.burnBaseDmgPerStack, 3.0);
                } else {
                  this.addPoisonStack(t, B.STATUS.poisonBaseDmgPerStack, 3.0);
                }
              }
            }
          }
        }

        if (gz.remaining <= 0) {
          this.groundZones.splice(i, 1);
        }
      }

      // 5. Update Traps (`traps` — Bẫy Bào Tử / Mìn Lửa)
      for (let i = this.traps.length - 1; i >= 0; i--) {
        const tr = this.traps[i];
        if (tr.armTimer > 0) {
          tr.armTimer = Math.max(0, tr.armTimer - dt);
          continue;
        }
        tr.life -= dt;
        if (tr.life <= 0) {
          this.traps.splice(i, 1);
          continue;
        }

        const pool = tr.caster.isPlayer ? this.creatures.slice() : [this.player];
        let triggered = false;
        for (const t of pool) {
          if (!t || t.isDead || t.hp <= 0 || (tr.caster.isPlayer && t.isKin)) continue;
          if (CS.hitCircle(tr, tr.radius, t, (t.scale || 1.0) * 0.5)) {
            triggered = true;
            break;
          }
        }

        if (triggered) {
          const isFireTrap = tr.skillDef?.trapElement === "fire";
          for (const t of pool) {
            if (!t || t.isDead || t.hp <= 0 || (tr.caster.isPlayer && t.isKin)) continue;
            if (CS.hitCircle(tr, tr.radius * 1.15, t, (t.scale || 1.0) * 0.5)) {
              this.applyHitToTarget(tr.caster, t, tr.dmg, tr.skillDef, 0);
            }
          }
          if (isFireTrap && tr.skillDef?.zoneRadius) {
            this.spawnGroundZone(tr.caster, tr.x, tr.z, tr.skillDef);
          }
          this.particles.push({
            x: tr.x,
            y: tr.y + 0.6,
            z: tr.z,
            color: isFireTrap ? "#f97316" : "#a3e635",
            radius: tr.radius * 1.25,
            life: 0.45,
            maxLife: 0.45,
          });
          this.traps.splice(i, 1);
        }
      }

      // 6. Update Particles & Lightning Arcs
      for (let i = this.particles.length - 1; i >= 0; i--) {
        this.particles[i].life -= dt;
        if (this.particles[i].life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
        this.lightningArcs[i].life -= dt;
        if (this.lightningArcs[i].life <= 0) this.lightningArcs.splice(i, 1);
      }

      // Advance Player sprite animation frame
      const clip = this.animator.getClip(this.player.animName, "down", this.evo.speciesId);
      this.player.animTimer += dt;
      const frameStep = 1 / Math.max(8, clip.fps);
      if (this.player.animTimer >= frameStep) {
        this.player.animTimer -= frameStep;
        if (clip.loop) {
          this.player.animFrame = (this.player.animFrame + 1) % clip.frames;
        } else {
          this.player.animFrame = Math.min(clip.frames - 1, this.player.animFrame + 1);
        }
      }

      // Update AI Ecosystem
      this.updateAIEcosystem(dt, metrics);

      // Smoothly update spherical 3D camera behind player
      const camDist = this.camera.distance + metrics.bodyScale * 4.0;
      const horizDist = camDist * Math.cos(this.camera.pitch);
      const vertDist = camDist * Math.sin(this.camera.pitch);
      const focusY = this.player.y + this.player.flightAltitude + 1.5;
      const targetCamX = this.player.x - Math.sin(this.camera.yaw) * horizDist;
      const targetCamZ = this.player.z - Math.cos(this.camera.yaw) * horizDist;
      const targetCamY = focusY + vertDist;

      this.camera.x += (targetCamX - this.camera.x) * Math.min(1, dt * 14);
      this.camera.z += (targetCamZ - this.camera.z) * Math.min(1, dt * 14);
      this.camera.y += (targetCamY - this.camera.y) * Math.min(1, dt * 14);

      this.updateHUDRealtime();
    }

    // =========================================================================
    // 3D SCENE, TELEGRAPH, PROJECTILE & CREATURE RENDERING
    // =========================================================================

    renderGroundPolygon3D(ctx, worldPoints, fillStyle, strokeStyle, lineWidth = 2) {
      const W = this.canvas.width;
      const H = this.canvas.height;
      const projected = [];
      for (const pt of worldPoints) {
        const y = this.world.getTerrainHeight(pt.x, pt.z) + 0.18;
        const p = this.world.project3D(pt.x, y, pt.z, this.camera, W, H);
        if (p.zCam <= 1.2) return;
        projected.push(p);
      }
      if (projected.length < 3) return;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(projected[0].sx, projected[0].sy);
      for (let i = 1; i < projected.length; i++) {
        ctx.lineTo(projected[i].sx, projected[i].sy);
      }
      ctx.closePath();
      if (fillStyle) {
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
      ctx.restore();
    }

    drawTelegraphsAndGroundZones(ctx) {
      // 1. Draw Active Ground Zones (`Vùng Độc` / `Thảm Dung Nham`)
      for (const gz of this.groundZones) {
        const isFire = gz.zoneType === "fire";
        const pts = [];
        const segs = 20;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push({ x: gz.x + Math.cos(a) * gz.radius, z: gz.z + Math.sin(a) * gz.radius });
        }
        this.renderGroundPolygon3D(
          ctx,
          pts,
          isFire ? "rgba(249, 115, 22, 0.38)" : "rgba(163, 230, 53, 0.34)",
          isFire ? "#fb923c" : "#a3e635",
          2.2
        );
      }

      // 2. Draw Active Traps (`Bẫy Bào Tử` / `Mìn Lửa`)
      for (const tr of this.traps) {
        const armed = tr.armTimer <= 0;
        const isFireTrap = tr.skillDef?.trapElement === "fire";
        const pts = [];
        const segs = 16;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push({ x: tr.x + Math.cos(a) * tr.radius, z: tr.z + Math.sin(a) * tr.radius });
        }
        this.renderGroundPolygon3D(
          ctx,
          pts,
          armed
            ? isFireTrap
              ? "rgba(249, 115, 22, 0.36)"
              : "rgba(168, 85, 247, 0.32)"
            : "rgba(148, 163, 184, 0.2)",
          armed ? (isFireTrap ? "#fb923c" : "#a3e635") : "#94a3b8",
          2
        );
      }

      // 3. Draw Landing Target Ring for in-flight Parabolic Boulders / Meteors
      for (const ap of this.arcProjectiles) {
        const pts = [];
        const segs = 18;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push({ x: ap.endX + Math.cos(a) * ap.explosionRadius, z: ap.endZ + Math.sin(a) * ap.explosionRadius });
        }
        this.renderGroundPolygon3D(ctx, pts, "rgba(245, 158, 11, 0.28)", ap.color || "#fbbf24", 2.5);
      }

      // 4. Draw Windup Ground Telegraphs (Player = Teal/Amber, AI Enemy = Bright Crimson/Orange)
      for (const tg of this.telegraphs) {
        const progress = Math.max(0, Math.min(1, 1 - tg.remaining / tg.totalWindup));
        const isEnemy = !tg.caster.isPlayer;
        const fillCol = isEnemy
          ? `rgba(244, 63, 94, ${0.22 + progress * 0.28})`
          : `rgba(45, 212, 191, ${0.20 + progress * 0.25})`;
        const strokeCol = isEnemy ? "#fb7185" : "#5eead4";
        const sk = tg.skillDef;

        if (sk.shape === "cone" || sk.shape === "fan_projectiles") {
          const pts = [{ x: tg.x, z: tg.z }];
          const deg = sk.shape === "fan_projectiles" ? (sk.spreadDeg || 36) + 14 : sk.angleDeg;
          const range = sk.shape === "fan_projectiles" ? sk.range || 18 : tg.effRange;
          const halfRad = ((deg * 0.5) * Math.PI) / 180;
          const steps = 14;
          for (let i = 0; i <= steps; i++) {
            const a = tg.yaw - halfRad + (i / steps) * (halfRad * 2);
            pts.push({
              x: tg.x + Math.sin(a) * range,
              z: tg.z + Math.cos(a) * range,
            });
          }
          this.renderGroundPolygon3D(ctx, pts, fillCol, strokeCol, 2.2);
        } else if (sk.shape === "circle" || sk.shape === "shield_burst" || sk.shape === "trap") {
          const r = sk.radius || sk.triggerRadius || 5.0;
          const pts = [];
          for (let i = 0; i < 20; i++) {
            const a = (i / 20) * Math.PI * 2;
            pts.push({ x: tg.x + Math.cos(a) * r, z: tg.z + Math.sin(a) * r });
          }
          this.renderGroundPolygon3D(ctx, pts, fillCol, strokeCol, 2.2);
        } else if (sk.shape === "dash_capsule" || sk.shape === "linear_projectile") {
          const dist = sk.dashDistance || sk.range || 9.0;
          const halfW = (sk.capsuleWidth || (sk.projectileRadius || 1.2) * 2) * 0.5;
          const fx = Math.sin(tg.yaw);
          const fz = Math.cos(tg.yaw);
          const px = Math.cos(tg.yaw) * halfW;
          const pz = -Math.sin(tg.yaw) * halfW;
          const p0 = { x: tg.x + px, z: tg.z + pz };
          const p1 = { x: tg.x - px, z: tg.z - pz };
          const p2 = { x: tg.x + fx * dist - px, z: tg.z + fz * dist - pz };
          const p3 = { x: tg.x + fx * dist + px, z: tg.z + fz * dist + pz };
          this.renderGroundPolygon3D(ctx, [p0, p1, p2, p3], fillCol, strokeCol, 2.2);
        } else if ((sk.shape === "arc_projectile" || sk.shape === "leap_slam") && tg.targetLanding) {
          const r = sk.explosionRadius || 3.4;
          const pts = [];
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            pts.push({
              x: tg.targetLanding.x + Math.cos(a) * r,
              z: tg.targetLanding.z + Math.sin(a) * r,
            });
          }
          this.renderGroundPolygon3D(
            ctx,
            pts,
            isEnemy ? "rgba(244, 63, 94, 0.34)" : "rgba(245, 158, 11, 0.32)",
            isEnemy ? "#fb7185" : "#fde047",
            2.4
          );
        } else if (sk.shape === "meteor_barrage" && tg.meteorLandings) {
          const r = sk.explosionRadius || 3.4;
          for (const land of tg.meteorLandings) {
            const pts = [];
            for (let i = 0; i < 16; i++) {
              const a = (i / 16) * Math.PI * 2;
              pts.push({ x: land.x + Math.cos(a) * r, z: land.z + Math.sin(a) * r });
            }
            this.renderGroundPolygon3D(ctx, pts, fillCol, strokeCol, 2.3);
          }
        }
      }
    }

    render() {
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      const weather = this.world.getCurrentWeather();

      // 1. Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.65);
      skyGrad.addColorStop(0, weather.skyTop);
      skyGrad.addColorStop(1, weather.skyHorizon);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);

      // 2. Smooth 3D Triangle Mesh Terrain
      const visibleTris = [];
      for (const tri of this.world.triangles) {
        const dx = tri.cx - this.camera.x;
        const dz = tri.cz - this.camera.z;
        if (dx * dx + dz * dz > this.camera.cullDistance * this.camera.cullDistance) continue;

        const p0 = this.world.project3D(tri.v0.x, tri.v0.y, tri.v0.z, this.camera, W, H);
        if (!p0.visible && p0.zCam <= 1.2) continue;
        const p1 = this.world.project3D(tri.v1.x, tri.v1.y, tri.v1.z, this.camera, W, H);
        const p2 = this.world.project3D(tri.v2.x, tri.v2.y, tri.v2.z, this.camera, W, H);

        if (p0.zCam <= 1.2 || p1.zCam <= 1.2 || p2.zCam <= 1.2) continue;
        if (!p0.visible && !p1.visible && !p2.visible) continue;

        const avgZ = (p0.zCam + p1.zCam + p2.zCam) / 3;
        visibleTris.push({ tri, p0, p1, p2, avgZ,
          near: Math.min(p0.forwardDepth, p1.forwardDepth, p2.forwardDepth),
          left: Math.min(p0.sx, p1.sx, p2.sx), right: Math.max(p0.sx, p1.sx, p2.sx),
          top: Math.min(p0.sy, p1.sy, p2.sy), bottom: Math.max(p0.sy, p1.sy, p2.sy),
        });
      }

      visibleTris.sort((a, b) => b.avgZ - a.avgZ);

      for (const item of visibleTris) {
        const { tri, p0, p1, p2 } = item;
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.closePath();
        ctx.fillStyle = tri.fillCol;
        ctx.fill();
        ctx.strokeStyle = tri.strokeCol;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // 2a-1. Draw Biome-Specific Ground Surface Details (Grass tufts, wildflowers, marsh veins, rock strata)
      for (const gd of this.world.groundDecals || []) {
        const dx = gd.x - this.camera.x;
        const dz = gd.z - this.camera.z;
        if (dx * dx + dz * dz > 46 * 46) continue;
        const proj = this.world.project3D(gd.x, gd.y + 0.05, gd.z, this.camera, W, H);
        if (!proj.visible) continue;
        this.drawGroundDecal(ctx, gd, proj);
      }

      // 2a-2. Draw 3D Translucent Water Surface Mesh with Animated Waves
      const visibleWater = [];
      for (const wtri of this.world.waterTriangles || []) {
        const dx = wtri.cx - this.camera.x;
        const dz = wtri.cz - this.camera.z;
        if (dx * dx + dz * dz > 85 * 85) continue;
        const p0 = this.world.project3D(wtri.v0.x, wtri.v0.y, wtri.v0.z, this.camera, W, H);
        const p1 = this.world.project3D(wtri.v1.x, wtri.v1.y, wtri.v1.z, this.camera, W, H);
        const p2 = this.world.project3D(wtri.v2.x, wtri.v2.y, wtri.v2.z, this.camera, W, H);
        if (p0.zCam <= 1.2 || p1.zCam <= 1.2 || p2.zCam <= 1.2) continue;
        if (!p0.visible && !p1.visible && !p2.visible) continue;
        const avgZ = (p0.zCam + p1.zCam + p2.zCam) / 3;
        visibleWater.push({ wtri, p0, p1, p2, avgZ });
      }
      visibleWater.sort((a, b) => b.avgZ - a.avgZ);

      const waveTime = performance.now() * 0.0025;
      for (const item of visibleWater) {
        const { wtri, p0, p1, p2 } = item;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.closePath();
        ctx.fillStyle = wtri.fillCol;
        ctx.fill();
        ctx.strokeStyle = wtri.strokeCol;
        ctx.lineWidth = 1.0;
        ctx.stroke();

        // Animated water ripple crest on nearby water triangles
        if (item.avgZ < 65) {
          const shimmer = 0.5 + 0.5 * Math.sin(waveTime + wtri.phase);
          if (shimmer > 0.65) {
            const cx = (p0.sx + p1.sx + p2.sx) / 3;
            const cy = (p0.sy + p1.sy + p2.sy) / 3;
            ctx.strokeStyle =
              wtri.biomeId === "toxic_marsh"
                ? `rgba(190, 242, 100, ${(shimmer - 0.5) * 0.9})`
                : `rgba(224, 242, 254, ${(shimmer - 0.5) * 0.9})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(cx - 7, cy);
            ctx.quadraticCurveTo(cx, cy - 3, cx + 7, cy);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 2b. Ground Telegraphs, Toxic/Lava Zones & Traps overlaid directly on 3D terrain
      this.drawTelegraphsAndGroundZones(ctx);

      // 3. Collect 3D Billboards
      const renderables = [];
      const now = this.simTime;

      for (const f of this.world.foods) {
        if (f.depletedUntil > now) continue;
        const proj = this.world.project3D(f.x, f.y, f.z, this.camera, W, H);
        if (proj.visible) renderables.push({ kind: "food", data: f, proj, zCam: proj.zCam });
      }

      for (const n of this.world.nests) {
        const proj = this.world.project3D(n.x, n.y, n.z, this.camera, W, H);
        if (proj.visible) renderables.push({ kind: "nest", data: n, proj, zCam: proj.zCam });
      }

      for (const lm of this.world.landmarks) {
        const proj = this.world.project3D(lm.x, lm.y, lm.z, this.camera, W, H);
        if (proj.visible) renderables.push({ kind: "landmark", data: lm, proj, zCam: proj.zCam });
      }

      for (const c of this.creatures) {
        const groundProj = this.world.project3D(c.x, c.y, c.z, this.camera, W, H);
        const bodyProj = this.world.project3D(c.x, c.y + c.flightAltitude, c.z, this.camera, W, H);
        if (bodyProj.scale && (bodyProj.visible || groundProj.visible)) {
          renderables.push({ kind: "ai_creature", data: c, groundProj, bodyProj, zCam: bodyProj.zCam });
        }
      }

      const pGroundProj = this.world.project3D(this.player.x, this.player.y, this.player.z, this.camera, W, H);
      const pBodyProj = this.world.project3D(
        this.player.x,
        this.player.y + this.player.flightAltitude,
        this.player.z,
        this.camera,
        W,
        H
      );
      if (pBodyProj.visible) {
        renderables.push({ kind: "player", groundProj: pGroundProj, bodyProj: pBodyProj, zCam: pBodyProj.zCam });
      }

      for (const pr of this.linearProjectiles) {
        const proj = this.world.project3D(pr.x, pr.y, pr.z, this.camera, W, H);
        if (proj.visible) renderables.push({ kind: "projectile", data: pr, proj, zCam: proj.zCam });
      }
      for (const ap of this.arcProjectiles) {
        if (ap.elapsed < 0) continue;
        const proj = this.world.project3D(ap.x, ap.y, ap.z, this.camera, W, H);
        if (proj.visible) renderables.push({ kind: "arc_boulder", data: ap, proj, zCam: proj.zCam });
      }
      for (const pt of this.particles) {
        const proj = this.world.project3D(pt.x, pt.y, pt.z, this.camera, W, H);
        if (proj.visible) renderables.push({ kind: "particle", data: pt, proj, zCam: proj.zCam });
      }

      renderables.sort((a, b) => b.zCam - a.zCam);

      const playerMetrics = this.evo.getGrowthMetrics();
      const playerVariants = this.evo.getPlayerGroupBlockVariants();
      const repState = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);

      for (const item of renderables) {
        if (item.kind === "landmark") {
          this.drawLandmark(ctx, item.data, item.proj);
        } else if (item.kind === "nest") {
          this.drawNestSite(ctx, item.data, item.proj, repState.canReproduce);
        } else if (item.kind === "food") {
          this.drawFoodNode(ctx, item.data, item.proj);
        } else if (item.kind === "projectile") {
          const r = Math.max(5, item.proj.scale * 0.55);
          ctx.fillStyle = item.data.color;
          ctx.beginPath();
          ctx.arc(item.proj.sx, item.proj.sy, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.kind === "arc_boulder") {
          const r = Math.max(7, item.proj.scale * 0.92);
          ctx.fillStyle = item.data.color || "#b45309";
          ctx.strokeStyle = "#fde68a";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(item.proj.sx, item.proj.sy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (item.kind === "particle") {
          const alpha = Math.max(0, item.data.life / item.data.maxLife);
          const r = Math.max(6, item.proj.scale * item.data.radius * (1.2 - alpha * 0.4));
          ctx.save();
          ctx.globalAlpha = alpha * 0.55;
          ctx.fillStyle = item.data.color;
          ctx.beginPath();
          ctx.arc(item.proj.sx, item.proj.sy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (item.bodyProj) {
          ctx.save();
          const size = item.data ? item.data.scale : playerMetrics.bodyScale;
          this.clipCreatureToTerrain(ctx, item.bodyProj, item.groundProj, size, visibleTris);
          if (item.kind === "player") {
            this.drawPlayerCreature(ctx, item.groundProj, item.bodyProj, playerMetrics, playerVariants);
          } else {
            this.drawAICreature(ctx, item.data, item.groundProj, item.bodyProj);
          }
          ctx.restore();
        }
      }

      // 4. Draw Chain Lightning Arcs in 3D screen space
      for (const arc of this.lightningArcs) {
        const p0 = this.world.project3D(arc.x0, arc.y0, arc.z0, this.camera, W, H);
        const p1 = this.world.project3D(arc.x1, arc.y1, arc.z1, this.camera, W, H);
        if (!p0.visible && !p1.visible) continue;
        const mx = (p0.sx + p1.sx) * 0.5 + Math.sin(this.simTime * 55) * 10;
        const my = (p0.sy + p1.sy) * 0.5 - 12;
        ctx.save();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(mx, my);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }
    }

    clipCreatureToTerrain(ctx, body, ground, size, faces) {
      // Include the rig, overhead labels and ground shadow in the screen-space bounds.
      const extent = 90 + 200 * size * body.scale / 26;
      const left = body.sx - extent, right = body.sx + extent;
      const top = body.sy - extent, bottom = Math.max(body.sy, ground.sy ?? body.sy) + extent;
      const depth = body.forwardDepth - 0.04;
      for (const face of faces) {
        if (face.near >= depth || face.left > right || face.right < left || face.top > bottom || face.bottom < top) continue;
        // Subtract only the portion between the camera and the upright sprite plane.
        const polygon = [];
        let a = face.p2;
        for (const b of [face.p0, face.p1, face.p2]) {
          if ((a.forwardDepth < depth) !== (b.forwardDepth < depth)) {
            const t = (depth - a.forwardDepth) / (b.forwardDepth - a.forwardDepth);
            const u = t * b.zCam / (a.zCam + t * (b.zCam - a.zCam));
            polygon.push({ sx: a.sx + u * (b.sx - a.sx), sy: a.sy + u * (b.sy - a.sy) });
          }
          if (b.forwardDepth < depth) polygon.push(b);
          a = b;
        }
        ctx.beginPath();
        ctx.rect(0, 0, this.canvas.width, this.canvas.height);
        ctx.moveTo(polygon[0].sx, polygon[0].sy);
        for (let k = 1; k < polygon.length; k++) ctx.lineTo(polygon[k].sx, polygon[k].sy);
        ctx.closePath();
        ctx.clip("evenodd");
      }
    }

    drawAICreature(ctx, c, groundProj, bodyProj) {
      const dir = this.world.resolveSpriteDirection(c.facingYaw, this.camera.yaw);
      const normal = this.world.getTerrainNormal(c.x, c.z);
      const slopeTilt = c.flightAltitude > 0.5 ? 0 : Math.max(-0.22, Math.min(0.22, normal.slopeGradX * 0.18));
      const spriteScale = (bodyProj.scale / 26) * c.scale;

      if (groundProj.visible) {
        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
        ctx.beginPath();
        ctx.ellipse(
          groundProj.sx,
          groundProj.sy,
          Math.max(8, 26 * spriteScale),
          Math.max(4, 11 * spriteScale),
          slopeTilt,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
      }

      this.animator.renderCreature(ctx, {
        speciesId: c.rigSpeciesId || "proto",
        dir,
        animName: c.animName,
        frame: c.animFrame,
        groundScreenX: bodyProj.sx,
        groundScreenY: bodyProj.sy,
        scale: spriteScale,
        slopeTiltRad: slopeTilt,
        variantOverrides: c.variants,
        tintFilter: c.tint !== "none" ? c.tint : null,
      });

      if (c.shieldHp > 0) {
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
        ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(bodyProj.sx, bodyProj.sy - 45 * spriteScale, 36 * spriteScale, 50 * spriteScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Overhead Name, State Icon & Elemental Statuses
      const headY = bodyProj.sy - 115 * spriteScale;
      ctx.save();
      ctx.textAlign = "center";

      let stateBadge = "";
      if (c.stunTimer > 0) stateBadge = "💫 CHOÁNG";
      else if (c.rootTimer > 0) stateBadge = "🕸️ TRÓI";
      else if (c.aiState === "alert") stateBadge = "❗ GẦM CẢNH BÁO";
      else if (c.aiState === "panting") stateBadge = "💦 THỞ DỐC (3s)";
      else if (c.aiState === "flee") stateBadge = "🏳️ BỎ CHẠY";
      else if (c.aiState === "recover") stateBadge = "💤 HỒI PHỤC";
      else if (c.aiState === "chase") stateBadge = "⚔️ TRUY ĐUỔI";

      if (c.isBoss && !c.isKin && c.hp <= c.maxHp * (B.FAUNA.bossEnrageThreshold || 0.55)) stateBadge += " 🔥 CUỒNG NỘ";
      if (c.poisonStacks?.length > 0) stateBadge += ` ☣️×${c.poisonStacks.length}`;
      if (c.burnStacks?.length > 0) stateBadge += ` 🔥×${c.burnStacks.length}`;
      if (c.frostStacks?.length > 0) stateBadge += ` ❄️×${c.frostStacks.length}`;
      if (c.shieldHp > 0) stateBadge += ` 🛡️`;

      if (stateBadge) {
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.fillStyle = c.aiState === "alert" || c.aiState === "chase" ? "#fda4af" : "#7dd3fc";
        ctx.fillText(stateBadge.trim(), bodyProj.sx, headY - 22);
      }

      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillStyle = c.isElemental
        ? "#fb923c"
        : c.diet === "herbivore"
        ? "#86efac"
        : c.diet === "apex"
        ? "#fda4af"
        : "#fde047";
      const prefix = c.isBoss ? "👑 " : c.isKin ? "🪺 " : c.isElemental ? "✦ " : "";
      ctx.fillText(`${prefix}${c.name}`, bodyProj.sx, headY - 9);

      const bw = c.isBoss ? 62 : 48;
      const bh = c.isBoss ? 6 : 5;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(bodyProj.sx - bw / 2, headY - 5, bw, bh);
      ctx.fillStyle = c.burnStacks?.length > 0 ? "#fb923c" : c.poisonStacks?.length > 0 ? "#a3e635" : "#f43f5e";
      ctx.fillRect(bodyProj.sx - bw / 2, headY - 5, bw * Math.max(0, c.hp / c.maxHp), bh);

      if (this.debugF3) {
        ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
        ctx.fillRect(bodyProj.sx - 75, headY - 54, 150, 26);
        ctx.font = "10px monospace";
        ctx.fillStyle = "#38bdf8";
        ctx.fillText(`[${c.aiState}] Pat:${c.patience.toFixed(1)}s`, bodyProj.sx, headY - 42);
        ctx.fillStyle = "#fde047";
        ctx.fillText(`HP:${Math.round(c.hp)}/${c.maxHp} ATK:${c.atk}`, bodyProj.sx, headY - 31);
      }
      ctx.restore();
    }

    drawPlayerCreature(ctx, groundProj, bodyProj, playerMetrics, playerVariants) {
      const dir = this.world.resolveSpriteDirection(this.player.facingYaw, this.camera.yaw);
      const normal = this.world.getTerrainNormal(this.player.x, this.player.z);
      const slopeTilt = this.player.flightAltitude > 0.5 ? 0 : Math.max(-0.22, Math.min(0.22, normal.slopeGradX * 0.18));
      const spriteScale = (bodyProj.scale / 26) * playerMetrics.bodyScale;

      if (groundProj.visible) {
        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
        ctx.beginPath();
        ctx.ellipse(
          groundProj.sx,
          groundProj.sy,
          Math.max(10, 30 * spriteScale),
          Math.max(5, 13 * spriteScale),
          slopeTilt,
          0,
          Math.PI * 2
        );
        ctx.fill();
        if (this.player.inWater) {
          ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(
            groundProj.sx,
            groundProj.sy,
            Math.max(14, 36 * spriteScale),
            Math.max(7, 16 * spriteScale),
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
        ctx.restore();
      }

      this.animator.renderCreature(ctx, {
        speciesId: "proto",
        dir,
        animName: this.player.animName,
        frame: this.player.animFrame,
        groundScreenX: bodyProj.sx,
        groundScreenY: bodyProj.sy,
        scale: spriteScale,
        slopeTiltRad: slopeTilt,
        variantOverrides: playerVariants,
        tintFilter: this.player.hurtFlashTimer > 0 ? "brightness(1.7) sepia(0.8) hue-rotate(-50deg)" : null,
      });

      if (this.player.shieldHp > 0) {
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
        ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(bodyProj.sx, bodyProj.sy - 46 * spriteScale, 38 * spriteScale, 52 * spriteScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Player overhead status badges
      const badges = [];
      if (this.player.poisonStacks.length > 0) badges.push(`☣️Độc×${this.player.poisonStacks.length}`);
      if (this.player.burnStacks.length > 0) badges.push(`🔥Bỏng×${this.player.burnStacks.length}`);
      if (this.player.frostStacks.length > 0) badges.push(`❄️ Tê cóng×${this.player.frostStacks.length}`);
      else if (this.player.slowTimer > 0) badges.push(`❄️Chậm ${this.player.slowPct}%`);
      if (this.player.rootTimer > 0) badges.push(`🕸️Trói`);
      if (this.player.stunTimer > 0) badges.push(`💫Choáng`);
      if (this.player.shieldHp > 0) badges.push(`🛡️${Math.round(this.player.shieldHp)}`);
      if (this.player.overchargeTimer > 0) badges.push(`⚡Quá tải`);
      if (badges.length > 0) {
        ctx.save();
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = this.player.overchargeTimer > 0 || this.player.shieldHp > 0 ? "#7dd3fc" : "#fda4af";
        ctx.fillText(badges.join(" "), bodyProj.sx, bodyProj.sy - 115 * spriteScale);
        ctx.restore();
      }
    }

    drawFoodNode(ctx, f, proj) {
      const r = Math.max(5, proj.scale * 0.52);
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.ellipse(proj.sx, proj.sy + r * 0.3, r * 1.1, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = f.color;
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy - r * 0.4, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (proj.zCam < 45) {
        ctx.font = "10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#e2e8f0";
        ctx.fillText(f.name, proj.sx, proj.sy - r * 1.8);
      }
      ctx.restore();
    }

    drawNestSite(ctx, n, proj, ready) {
      const r = Math.max(10, proj.scale * 1.35);
      ctx.save();
      const isElem = n.isElementalNest || ["magma_frog", "frost_golem", "storm_construct"].includes(n.speciesId);
      ctx.fillStyle = n.isHome
        ? ready
          ? "rgba(45, 212, 191, 0.38)"
          : "rgba(56, 189, 248, 0.24)"
        : isElem
        ? "rgba(249, 115, 22, 0.34)"
        : "rgba(148, 163, 184, 0.22)";
      ctx.strokeStyle = n.isHome ? (ready ? "#2dd4bf" : "#38bdf8") : isElem ? "#fb923c" : "#94a3b8";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(proj.sx, proj.sy, r * 1.45, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (proj.zCam < 70) {
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = n.isHome ? (ready ? "#5eead4" : "#bae6fd") : isElem ? "#fdba74" : "#cbd5e1";
        const label = n.isHome
          ? ready
            ? "🪺 Tổ dòng lai (sẵn sàng Sinh Sản)"
            : "🪺 Nhà dòng lai của bạn"
          : isElem
          ? `🌋 Tổ Nguyên Tố: ${n.owner || "Cổ đại"} (Thủ lĩnh)`
          : `🪺 Tổ ${n.owner || "loài khác"} (Thủ lĩnh)`;
        ctx.fillText(label, proj.sx, proj.sy - r * 0.9);
      }
      ctx.restore();
    }

    drawGroundDecal(ctx, gd, proj) {
      const s = Math.max(4, proj.scale * 0.58);
      const x = proj.sx;
      const y = proj.sy;
      ctx.save();
      if (gd.decalKind === "grass_blades") {
        // Lush Meadow grass blades on the ground
        ctx.strokeStyle = "#4ade80";
        ctx.lineWidth = Math.max(1.2, s * 0.22);
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(x + i * s * 0.55, y);
          ctx.quadraticCurveTo(x + i * s * 0.85, y - s * 0.7, x + i * s * 1.05, y - s * 1.15);
          ctx.stroke();
        }
      } else if (gd.decalKind === "wildflower_patch") {
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.4, y);
        ctx.lineTo(x - s * 0.6, y - s * 0.9);
        ctx.moveTo(x + s * 0.4, y);
        ctx.lineTo(x + s * 0.6, y - s * 0.85);
        ctx.stroke();
        ctx.fillStyle = gd.seedVal > 0.82 ? "#f472b6" : "#fde047";
        ctx.beginPath();
        ctx.arc(x - s * 0.6, y - s * 0.95, Math.max(2, s * 0.28), 0, Math.PI * 2);
        ctx.arc(x + s * 0.6, y - s * 0.9, Math.max(2, s * 0.25), 0, Math.PI * 2);
        ctx.fill();
      } else if (gd.decalKind === "marsh_moss" || gd.decalKind === "toxic_vein") {
        // Toxic Marsh glowing moss rings & veins
        ctx.fillStyle = gd.decalKind === "toxic_vein" ? "rgba(163, 230, 53, 0.42)" : "rgba(139, 92, 246, 0.38)";
        ctx.beginPath();
        ctx.ellipse(x, y, s * 1.3, s * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Windswept Crags stone slabs & pebbles
        ctx.fillStyle = "rgba(87, 83, 78, 0.65)";
        ctx.strokeStyle = "rgba(214, 211, 209, 0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y, s * 1.1, s * 0.48, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    drawLandmark(ctx, lm, proj) {
      const s = Math.max(9, proj.scale * 1.55 * lm.scale);
      const x = proj.sx;
      const y = proj.sy;
      const pt = lm.propType || "lush_tree";
      ctx.save();

      // Ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.beginPath();
      ctx.ellipse(x, y + s * 0.1, s * 1.05, s * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      if (pt === "lush_tree") {
        // Thảo Nguyên: Multi-canopy ancient broad-leaf tree with roots & bark highlight
        ctx.fillStyle = "#5c3a21";
        ctx.strokeStyle = "#2e1c10";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.38, y);
        ctx.quadraticCurveTo(x - s * 0.22, y - s * 0.8, x - s * 0.24, y - s * 1.6);
        ctx.lineTo(x + s * 0.24, y - s * 1.6);
        ctx.quadraticCurveTo(x + s * 0.22, y - s * 0.8, x + s * 0.38, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Layered emerald foliage crowns
        const crowns = [
          { ox: -s * 0.65, oy: -s * 1.65, r: s * 0.82, col: "#15803d" },
          { ox: s * 0.65, oy: -s * 1.65, r: s * 0.82, col: "#166534" },
          { ox: 0, oy: -s * 2.15, r: s * 0.98, col: "#16a34a" },
          { ox: -s * 0.2, oy: -s * 2.35, r: s * 0.55, col: "#4ade80" },
        ];
        for (const c of crowns) {
          ctx.fillStyle = c.col;
          ctx.beginPath();
          ctx.arc(x + c.ox, y + c.oy, c.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (pt === "grass_clump") {
        // Thảo Nguyên: Rich multi-blade grass clump
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = Math.max(1.8, s * 0.18);
        const blades = [-0.7, -0.35, 0, 0.35, 0.7];
        for (const b of blades) {
          ctx.beginPath();
          ctx.moveTo(x + b * s * 0.4, y);
          ctx.quadraticCurveTo(x + b * s * 0.8, y - s * 0.65, x + b * s * 1.15, y - s * (1.05 - Math.abs(b) * 0.25));
          ctx.stroke();
        }
      } else if (pt === "flower_bush") {
        // Thảo Nguyên: Flowering bush with blossoms
        ctx.fillStyle = "#15803d";
        ctx.beginPath();
        ctx.arc(x - s * 0.35, y - s * 0.45, s * 0.55, 0, Math.PI * 2);
        ctx.arc(x + s * 0.35, y - s * 0.45, s * 0.55, 0, Math.PI * 2);
        ctx.arc(x, y - s * 0.68, s * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f472b6";
        ctx.beginPath();
        ctx.arc(x - s * 0.28, y - s * 0.65, s * 0.16, 0, Math.PI * 2);
        ctx.arc(x + s * 0.26, y - s * 0.55, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(x + s * 0.02, y - s * 0.88, s * 0.15, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt === "meadow_rock") {
        // Thảo Nguyên: Rounded mossy boulder
        ctx.fillStyle = "#64748b";
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(x, y - s * 0.42, s * 0.88, s * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Green moss cap
        ctx.fillStyle = "#22c55e";
        ctx.beginPath();
        ctx.ellipse(x - s * 0.1, y - s * 0.72, s * 0.62, s * 0.25, -0.1, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt === "water_lily") {
        // Floating water lily pad & lotus flower on meadow water
        ctx.fillStyle = "#16a34a";
        ctx.beginPath();
        ctx.ellipse(x, y, s * 0.85, s * 0.38, 0, 0.2, Math.PI * 1.9);
        ctx.fill();
        ctx.fillStyle = "#fbcfe8";
        ctx.beginPath();
        ctx.arc(x, y - s * 0.15, s * 0.26, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt === "swamp_tree") {
        // Đầm Lầy: Twisted mangrove tree with hanging glowing toxic vines
        ctx.strokeStyle = "#3b1d5e";
        ctx.lineWidth = Math.max(3, s * 0.34);
        ctx.beginPath();
        ctx.moveTo(x - s * 0.45, y + s * 0.1);
        ctx.quadraticCurveTo(x, y - s * 0.6, x, y - s * 1.7);
        ctx.moveTo(x + s * 0.45, y + s * 0.1);
        ctx.quadraticCurveTo(x, y - s * 0.6, x - s * 0.7, y - s * 2.1);
        ctx.moveTo(x, y - s * 1.3);
        ctx.lineTo(x + s * 0.75, y - s * 2.0);
        ctx.stroke();

        // Dark purple-moss canopy & hanging glowing lime vines
        ctx.fillStyle = "rgba(88, 28, 135, 0.88)";
        ctx.beginPath();
        ctx.ellipse(x - s * 0.55, y - s * 2.1, s * 0.75, s * 0.42, 0, 0, Math.PI * 2);
        ctx.ellipse(x + s * 0.55, y - s * 2.0, s * 0.72, s * 0.40, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#a3e635";
        ctx.lineWidth = Math.max(1.4, s * 0.1);
        for (const vx of [-0.75, -0.35, 0.35, 0.75]) {
          ctx.beginPath();
          ctx.moveTo(x + vx * s, y - s * 1.85);
          ctx.lineTo(x + vx * s, y - s * 1.15);
          ctx.stroke();
        }
      } else if (pt === "spore_mushroom") {
        // Đầm Lầy: Giant glowing spotted spore mushroom
        ctx.fillStyle = "#581c87";
        ctx.beginPath();
        ctx.moveTo(x - s * 0.26, y);
        ctx.quadraticCurveTo(x - s * 0.14, y - s * 0.8, x - s * 0.2, y - s * 1.35);
        ctx.lineTo(x + s * 0.2, y - s * 1.35);
        ctx.quadraticCurveTo(x + s * 0.14, y - s * 0.8, x + s * 0.26, y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#84cc16";
        ctx.strokeStyle = "#365314";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(x, y - s * 1.4, s * 1.18, s * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ecfccb";
        for (const [ox, oy, rr] of [[-0.45, -1.48, 0.18], [0.38, -1.45, 0.16], [0, -1.62, 0.2]]) {
          ctx.beginPath();
          ctx.arc(x + ox * s, y + oy * s, rr * s, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (pt === "marsh_reeds") {
        // Đầm Lầy: Swamp reeds / cattails growing in mud & shallow water
        ctx.strokeStyle = "#65a30d";
        ctx.lineWidth = Math.max(1.5, s * 0.14);
        for (const rx of [-0.45, 0, 0.45]) {
          ctx.beginPath();
          ctx.moveTo(x + rx * s, y);
          ctx.lineTo(x + rx * s * 1.2, y - s * 1.35);
          ctx.stroke();
          ctx.fillStyle = "#581c87";
          ctx.beginPath();
          ctx.ellipse(x + rx * s * 1.15, y - s * 1.1, s * 0.12, s * 0.26, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (pt === "marsh_rock") {
        // Đầm Lầy: Corroded obsidian rock with glowing toxic crystal nodules
        ctx.fillStyle = "#3b0764";
        ctx.strokeStyle = "#1e1b4b";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.85, y);
        ctx.lineTo(x - s * 0.55, y - s * 0.85);
        ctx.lineTo(x + s * 0.25, y - s * 0.95);
        ctx.lineTo(x + s * 0.85, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#a3e635";
        ctx.beginPath();
        ctx.arc(x - s * 0.2, y - s * 0.5, s * 0.18, 0, Math.PI * 2);
        ctx.arc(x + s * 0.25, y - s * 0.38, s * 0.14, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt === "crag_boulder") {
        // Đỉnh Đá: Multi-faceted jagged mountain boulder
        ctx.fillStyle = "#78716c";
        ctx.strokeStyle = "#292524";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.95, y);
        ctx.lineTo(x - s * 0.65, y - s * 1.35);
        ctx.lineTo(x - s * 0.05, y - s * 1.95);
        ctx.lineTo(x + s * 0.68, y - s * 1.25);
        ctx.lineTo(x + s * 0.95, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Lit rock facet
        ctx.fillStyle = "#a8a29e";
        ctx.beginPath();
        ctx.moveTo(x - s * 0.95, y);
        ctx.lineTo(x - s * 0.65, y - s * 1.35);
        ctx.lineTo(x - s * 0.05, y - s * 1.95);
        ctx.lineTo(x - s * 0.15, y);
        ctx.closePath();
        ctx.fill();
      } else if (pt === "crystal_spire") {
        // Đỉnh Đá: Glowing emerald/amber mineral crystal cluster
        const cols = ["#10b981", "#34d399", "#f59e0b"];
        const spires = [
          { ox: -0.42, h: 1.45, w: 0.28, c: cols[0] },
          { ox: 0.38, h: 1.35, w: 0.26, c: cols[2] },
          { ox: 0, h: 2.05, w: 0.34, c: cols[1] },
        ];
        for (const sp of spires) {
          ctx.fillStyle = sp.c;
          ctx.strokeStyle = "#064e3b";
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(x + (sp.ox - sp.w) * s, y);
          ctx.lineTo(x + sp.ox * s, y - sp.h * s);
          ctx.lineTo(x + (sp.ox + sp.w) * s, y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (pt === "crag_pine") {
        // Đỉnh Đá: Hardy alpine pine tree
        ctx.fillStyle = "#451a03";
        ctx.fillRect(x - s * 0.18, y - s * 1.2, s * 0.36, s * 1.2);
        for (let tier = 0; tier < 3; tier++) {
          const ty = y - s * (0.7 + tier * 0.55);
          const tw = s * (1.05 - tier * 0.22);
          const th = s * 0.85;
          ctx.fillStyle = tier === 2 ? "#0d9488" : "#115e59";
          ctx.beginPath();
          ctx.moveTo(x - tw, ty);
          ctx.lineTo(x, ty - th);
          ctx.lineTo(x + tw, ty);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        // crag_slate: Flat layered mountain rock slabs
        ctx.fillStyle = "#57534e";
        ctx.strokeStyle = "#292524";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(x, y - s * 0.2, s * 1.1, s * 0.38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#78716c";
        ctx.beginPath();
        ctx.ellipse(x - s * 0.15, y - s * 0.42, s * 0.75, s * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // =========================================================================
    // STEP 5: HUD, ACTION SLOTS & MODAL TABS ("Loài & Đột Biến")
    // =========================================================================

    renderMissionPanel() {
      const panel = document.getElementById("missionPanel");
      if (!panel || !this.missions) return;
      const now = Date.now();
      const till = Math.max(0, Math.ceil((this.missions.nextRefreshAt - now) / 1000));
      panel.replaceChildren();
      const title = document.createElement("strong");
      title.textContent = `Nhiệm vụ Mẫu Phôi • đổi sau ${Math.floor(till / 60)}:${String(till % 60).padStart(2, "0")}`;
      panel.appendChild(title);
      for (const q of this.missions.board) {
        const line = document.createElement("div");
        line.className = "mission-line" + (q.done ? " done" : "");
        const seconds = Math.max(0, Math.ceil((q.expiresAt - now) / 1000));
        const part = window.HYBRID_PARTS?.[q.part];
        const partTag = part ? ` • Phôi: ${part.icon} ${part.name}` : "";
        line.textContent = `${q.rarity.toUpperCase()} • ${q.name} ${q.done ? "✓ (Chờ Sinh Sản)" : `${q.progress}/${q.targetCount}`} • ${Math.ceil(seconds / 60)}p • +${q.gp} gen${partTag}`;
        panel.appendChild(line);
      }
    }

    updateHUDRealtime() {
      document.getElementById("btnFlight").textContent = this.player.isFlying ? "Hạ cánh [F]" : "Bay [F] (cần gen cánh)";
      const b = this.world.getBiomeData(this.player.x, this.player.z).dominant;
      const w = this.world.getCurrentWeather();
      const power = this.evo.getPowerAssessment();

      const shieldTag = this.player.shieldHp > 0 ? ` (+${Math.round(this.player.shieldHp)}🛡️)` : "";
      document.getElementById("hudHpText").textContent = `${Math.max(0, Math.round(this.player.hp))}/${this.player.maxHp}${shieldTag}`;
      document.getElementById("hudHpFill").style.width = `${Math.max(0, Math.min(100, (this.player.hp / this.player.maxHp) * 100))}%`;

      document.getElementById("hudHungerText").textContent = `${Math.round(this.player.hunger)}%`;
      document.getElementById("hudHungerFill").style.width = `${Math.max(0, Math.min(100, this.player.hunger))}%`;

      document.getElementById("hudStaminaText").textContent = `${Math.round(this.player.stamina)}/${this.player.maxStamina}`;
      document.getElementById("hudStaminaFill").style.width = `${Math.max(0, Math.min(100, (this.player.stamina / this.player.maxStamina) * 100))}%`;

      document.getElementById("hudBiomeLine").textContent = `Vùng: ${b.name}`;
      document.getElementById("hudWeatherLine").textContent = `${w.name}`;

      const threatEl = document.getElementById("hudThreatLine");
      if (threatEl) {
        threatEl.textContent = `Bậc Nguy Hiểm ${power.threatTier} (Power ${power.powerScore}) • Quái ×${power.hpMult.toFixed(2)} HP / ×${power.atkMult.toFixed(2)} ATK • Sinh vật ${this.creatures.length}/${B.FAUNA.populationCap}`;
      }

      // Top-center Boss HUD Banner for nearby Bosses
      const bossBanner = document.getElementById("bossHudBanner");
      if (bossBanner) {
        let nearestBoss = null;
        let bestDist = 32;
        for (const c of this.creatures) {
          if (!c || c.hp <= 0 || !c.isBoss || c.isKin) continue;
          const d = Math.hypot(c.x - this.player.x, c.z - this.player.z);
          const detectCap = c.aiState === "chase" || c.provokedByPlayer ? 40 : 30;
          if (d <= detectCap && d < bestDist) {
            bestDist = d;
            nearestBoss = c;
          }
        }
        if (nearestBoss) {
          bossBanner.style.display = "block";
          const enraged = nearestBoss.hp <= nearestBoss.maxHp * (B.FAUNA.bossEnrageThreshold || 0.55);
          document.getElementById("bossHudName").textContent = `👑 ${nearestBoss.name}${enraged ? " • 🔥 CUỒNG NỘ" : ""}`;
          const bShield = nearestBoss.shieldHp > 0 ? ` (+${Math.round(nearestBoss.shieldHp)}🛡️)` : "";
          document.getElementById("bossHudHpText").textContent = `${Math.max(0, Math.round(nearestBoss.hp))}/${nearestBoss.maxHp} HP${bShield}`;
          document.getElementById("bossHudFill").style.width = `${Math.max(0, Math.min(100, (nearestBoss.hp / nearestBoss.maxHp) * 100))}%`;
          const shFill = document.getElementById("bossHudShieldFill");
          if (shFill) {
            shFill.style.width = `${Math.max(0, Math.min(100, ((nearestBoss.shieldHp || 0) / nearestBoss.maxHp) * 100))}%`;
          }
        } else {
          bossBanner.style.display = "none";
        }
      }

      // Action slot cooldown overlays
      const basicOverlay = document.getElementById("cdSlotBasic");
      if (this.player.basicAttackCd > 0.05) {
        basicOverlay.style.display = "flex";
        basicOverlay.textContent = this.player.basicAttackCd.toFixed(1);
      } else {
        basicOverlay.style.display = "none";
      }

      for (let i = 0; i < 3; i++) {
        const skId = this.evo.equippedSkills[i];
        const ov = document.getElementById(`cdSlotSkill${i}`);
        const cd = skId ? this.player.skillCooldowns[skId] || 0 : 0;
        if (cd > 0.05) {
          ov.style.display = "flex";
          ov.textContent = cd.toFixed(1);
        } else {
          ov.style.display = "none";
        }
      }

      // Reproduction button status
      const rep = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);
      const btnRep = document.getElementById("btnReproduce");
      btnRep.disabled = !rep.canReproduce;
      btnRep.textContent = rep.canReproduce
        ? "🪺 Sinh sản & Cấy Bộ Phận (sẵn sàng)"
        : `🪺 Sinh Sản (${rep.missingText})`;
    }

    updateAllUI() {
      const m = this.evo.getGrowthMetrics();
      const passives = this.evo.getPassiveBonuses();
      const sp = this.evo.getCurrentSpecies();
      const power = this.evo.getPowerAssessment();
      const parts = window.HYBRID_PARTS || {};
      const waitingBlueprints = this.evo.unlockedParts.filter((id) => parts[id] && this.evo.equippedParts[parts[id].group] !== id).length;

      document.getElementById("hudGenBadge").textContent = `Thế hệ #${this.evo.generation} • ${sp.icon} ${sp.name} • Sinh sản ${this.evo.reproductionCount}`;
      document.getElementById("hudStageBadge").textContent = `Cấp ${m.stage} (${m.bodyScale}x)`;

      const regEl = document.getElementById("hudRegressionPill");
      if (this.evo.lastTransitionType === "death") {
        regEl.style.display = "inline-block";
        regEl.style.background = "rgba(244, 63, 94, 0.22)";
        regEl.style.color = "#fda4af";
        regEl.textContent = `Chết: -20% EP (-${this.evo.lastRegressionLostEP} EP) & mất mẫu chưa giải mã | Giữ Đột Biến & Bộ Phận Đã Cấy`;
      } else if (this.evo.lastTransitionType === "reproduce") {
        regEl.style.display = "inline-block";
        regEl.style.background = "rgba(16, 185, 129, 0.22)";
        regEl.style.color = "#6ee7b7";
        regEl.textContent = `Sinh sản: EP về 0; +${m.reproductionBonusPct}% HP/ATK; đã cấy bộ phận sang đời con`;
      } else {
        regEl.style.display = "none";
      }

      document.getElementById("hudEvoText").textContent = `Đời này: ${this.evo.currentLifeEP}/200 EP (Tổng: ${m.totalEP} EP)`;
      document.getElementById("hudEvoFill").style.width = `${Math.min(100, (this.evo.currentLifeEP / 200) * 100)}%`;

      document.getElementById("hudGeneText").textContent = `Điểm gen: ${this.evo.genePoints} • Đã cấy: ${power.equippedCount}/4 • Phôi chờ: ${waitingBlueprints}`;
      document.getElementById("hudGeneFill").style.width = `${Math.min(100, (this.evo.genePoints / 16) * 100)}%`;

      document.getElementById("hudSeedLine").textContent = `Seed: ${this.evo.currentSeed}`;

      // Passive Mutations strip on HUD
      const pStrip = document.getElementById("hudPassiveStrip");
      pStrip.innerHTML = "";
      if (passives.activePassives.length === 0) {
        const span = document.createElement("span");
        span.style.fontSize = "10px";
        span.style.color = "#94a3b8";
        span.textContent = "Chưa nâng gen. Cấy bộ phận khi Sinh Sản rồi nâng nhánh gen tương ứng trong Hồ sơ [C].";
        pStrip.appendChild(span);
      } else {
        for (const p of passives.activePassives) {
          const chip = document.createElement("span");
          chip.className = "passive-chip";
          chip.textContent = `${p.icon} ${p.name}`;
          pStrip.appendChild(chip);
        }
      }

      // Basic attack and three player-equipped active slots.
      const basicDef = this.evo.getEffectiveSkillParams(sp.basicSkillId);
      if (basicDef) {
        const bBtn = document.getElementById("btnSlotBasic");
        bBtn.querySelector(".slot-icon").textContent = basicDef.icon;
        bBtn.querySelector(".slot-name").textContent = basicDef.name;
        bBtn.title = `${basicDef.name}: ${basicDef.desc}`;
      }

      for (let i = 0; i < 3; i++) {
        const btn = document.getElementById(`btnSlotSkill${i}`);
        const skId = this.evo.equippedSkills[i];
        const skDef = skId ? this.evo.getEffectiveSkillParams(skId) : null;
        const iconEl = btn.querySelector(".slot-icon");
        const nameEl = btn.querySelector(".slot-name");

        if (skDef) {
          btn.classList.remove("slot-empty");
          iconEl.textContent = skDef.icon;
          nameEl.textContent = skDef.name;
          btn.title = `${skDef.name} (Hồi ${skDef.cooldown}s, ${skDef.staminaCost} Thể lực): ${skDef.desc}`;
        } else {
          btn.classList.add("slot-empty");
          iconEl.textContent = "🔒";
          nameEl.textContent = `Chưa gắn chiêu`;
          btn.title = "Hoàn thành nhiệm vụ để lấy Mẫu Phôi -> Chọn cấy khi Sinh Sản -> Gán kỹ năng tại Hồ sơ [C].";
        }
      }

      this.updateHUDRealtime();
      if (document.getElementById("charModal").classList.contains("open")) {
        this.renderModalContent();
      }
    }

    setMenu(id) {
      if (this.openMenu) document.getElementById(this.openMenu)?.classList.remove("open");
      this.openMenu = id;
      if (id) {
        document.getElementById(id)?.classList.add("open");
        if (document.pointerLockElement === this.canvas) {
          try {
            document.exitPointerLock?.();
          } catch (_) {}
        }
      } else if (this.camlockEnabled && document.pointerLockElement !== this.canvas) {
        try {
          this.canvas.requestPointerLock?.();
        } catch (_) {}
      }
      this.keys = {};
      Object.assign(this.joystick, { active: false, dx: 0, dy: 0, id: null });
      document.getElementById("joystickKnob").style.transform = "translate(0px, 0px)";
      this.cameraDrag.active = false;
      this.lastTime = performance.now();
      this.updateCamlockUI();
    }

    toggleCamlock() {
      this.setCamlock(!this.camlockEnabled);
    }

    setCamlock(enable) {
      this.camlockEnabled = !!enable;
      this.cameraDrag.active = false;
      if (this.camlockEnabled && !this.openMenu) {
        try {
          this.canvas.requestPointerLock?.();
        } catch (_) {}
        this.pushToast("🔒 Đã BẬT Camlock (Kiểu Roblox): Lia chuột để xoay góc nhìn 360°, Click trái để đánh!", "#38bdf8");
      } else {
        if (document.pointerLockElement === this.canvas) {
          try {
            document.exitPointerLock?.();
          } catch (_) {}
        }
        if (!enable) {
          this.pushToast("🔓 Đã TẮT Camlock (Nhấn Shift để bật lại).", "#94a3b8");
        }
      }
      this.updateCamlockUI();
    }

    updateCamlockUI() {
      const btn = document.getElementById("btnCamlock");
      const cross = document.getElementById("camlockCrosshair");
      if (btn) {
        btn.textContent = this.camlockEnabled ? "🔒 Camlock: BẬT [Shift]" : "🔓 Camlock: TẮT [Shift]";
        btn.classList.toggle("camlock-on", this.camlockEnabled);
      }
      if (cross) {
        cross.classList.toggle("active", this.camlockEnabled && !this.openMenu);
      }
    }

    renderHomeModalSummary() {
      const box = document.getElementById("homeCurrentSaveSummary");
      const seedInp = document.getElementById("homeSeedInput");
      if (seedInp && !seedInp.value) {
        seedInp.value = this.evo.currentSeed;
      }
      if (!box) return;
      const sp = this.evo.getCurrentSpecies();
      const m = this.evo.getGrowthMetrics();
      const power = this.evo.getPowerAssessment();
      const passives = this.evo.getPassiveBonuses();
      box.innerHTML = `
        <div style="background:rgba(7,17,24,0.75); border:1px solid rgba(45,212,191,0.3); border-radius:10px; padding:10px;">
          <div><strong>Thế hệ:</strong> #${this.evo.generation} • <strong>Loài:</strong> ${sp.icon} ${sp.name}</div>
          <div><strong>Bậc Nguy Hiểm:</strong> Tier ${power.threatTier} (Power ${power.powerScore}) • <strong>Bộ phận đã cấy:</strong> ${power.equippedCount}/4</div>
          <div><strong>Seed hiện tại:</strong> <code>${this.evo.currentSeed}</code> • <strong>EP:</strong> ${this.evo.currentLifeEP}/200</div>
          <div><strong>Đột biến di truyền đang mang:</strong> ${
            passives.activePassives.length
              ? passives.activePassives.map((p) => `${p.icon} ${p.name}`).join(", ")
              : "Chưa có"
          }</div>
        </div>
      `;
    }

    toggleModal(forceState) {
      const open = forceState ?? !this.openMenu;
      this.setMenu(open ? "charModal" : null);
      if (open) this.renderModalContent();
    }

    toggleFlight() {
      const p = this.player;
      if (!this.evo.equippedSkills.includes("hybrid_flight") || !this.evo.equippedParts.Wings) {
        this.pushToast("Cần cấy Cánh khi Sinh Sản và gắn kỹ năng Bay vào 1 trong 3 ô chủ động!");
        return;
      }
      if (this.openMenu || p.isDead || p.stunTimer > 0) return;
      if (!p.isFlying && (p.rootTimer > 0 || p.stamina < 8)) return;
      p.isFlying = !p.isFlying;
    }

    renderModalContent() {
      const body = document.getElementById("modalBodyContent");
      const m = this.evo.getGrowthMetrics();
      const passives = this.evo.getPassiveBonuses();
      const sp = this.evo.getCurrentSpecies();
      const power = this.evo.getPowerAssessment();
      const rep = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);
      const parts = window.HYBRID_PARTS || {};
      const groupLabels = window.HYBRID_GROUP_LABELS || { Head: "Đầu", Body: "Thân", Wings: "Cánh", Tail: "Đuôi / Lõi" };

      if (this.activeModalTab === "overview") {
        const skillOptions = this.evo.getAvailableSkillIds();
        const headId = this.evo.equippedParts.Head;
        const allowedBasicEffects = [{ val: "none", label: "Vuốt Nguyên Thuỷ" }];
        if (headId === "scorpion_head") allowedBasicEffects.push({ val: "poison", label: "☣️ Vuốt Độc Bọ Cạp (+Độc)" });
        if (headId === "beetle_horn") allowedBasicEffects.push({ val: "horn_knock", label: "🪲 Húc Sừng Tê Giác (+Đẩy lùi)" });
        if (headId === "magma_frog_head") allowedBasicEffects.push({ val: "burn", label: "🔥 Hàm Nham Thạch (+Thiêu đốt)" });
        if (headId === "frost_golem_head") allowedBasicEffects.push({ val: "frost", label: "❄️ Vuốt Hàn Băng (+Tê cóng)" });

        if (!allowedBasicEffects.some((opt) => opt.val === this.evo.basicEffect)) {
          this.evo.basicEffect = "none";
        }

        const elemNames = {
          magma_frog: "🌋 Ếch Lửa Dung Nham",
          frost_golem: "❄️ Cự Thạch Băng Giá",
          storm_construct: "⚡ Tinh Linh Bão Điện",
        };
        const awakenedText = power.unlockedElementals.length
          ? power.unlockedElementals.map((k) => elemNames[k] || k).join(" • ")
          : "Chưa thức tỉnh (Đạt Bậc Nguy Hiểm 2/3/4 để xuất hiện Ếch Lửa, Cự Thạch Băng, Tinh Linh Bão Điện)";

        const bodySlotsHtml = ["Head", "Body", "Wings", "Tail"]
          .map((slot) => {
            const pid = this.evo.equippedParts[slot];
            const pObj = pid ? parts[pid] : null;
            return `<div class="stat-item"><span>${groupLabels[slot]}:</span><span class="stat-val">${
              pObj ? `${pObj.icon} ${pObj.name}` : "Nguyên thuỷ"
            }</span></div>`;
          })
          .join("");

        body.innerHTML = `<div class="grid-2col">
          <div class="info-box"><h4>Cá thể lai đời #${this.evo.generation} • Bậc Nguy Hiểm ${power.threatTier}</h4>
            <div class="stat-grid">
              <div class="stat-item"><span>EP đời này:</span><span class="stat-val">${this.evo.currentLifeEP}/${B.REPRODUCTION.minLifeEP}</span></div>
              <div class="stat-item"><span>HP / ATK / Tốc:</span><span class="stat-val">${m.maxHp} / ${m.baseAtk} / ${m.baseSpeed}</span></div>
              <div class="stat-item"><span>Kích thước:</span><span class="stat-val">${m.bodyScale}x</span></div>
              <div class="stat-item"><span>Điểm Sức Mạnh:</span><span class="stat-val">${power.powerScore} (Quái ×${power.hpMult.toFixed(2)} HP)</span></div>
              <div class="stat-item"><span>Đã sinh sản:</span><span class="stat-val">${this.evo.reproductionCount} lần (+${m.reproductionBonusPct}% HP/ATK)</span></div>
              <div class="stat-item"><span>Tổ nhà:</span><span class="stat-val">${rep.nestOk ? "Đã ở gần" : "Cách " + rep.minNestDist.toFixed(0) + "m"}</span></div>
              ${bodySlotsHtml}
            </div>
            <p style="font-size:11.5px; color:#fdba74; margin-top:8px;"><strong>Loài Phi Sinh Vật đã thức tỉnh:</strong> ${awakenedText}</p>
            <h4 style="margin-top:10px;">Kỹ năng bị động đang kích hoạt</h4>
            <p style="font-size:12px;">${passives.activePassives.map((p) => p.icon + " " + p.name).join(" • ") || "Chưa nâng nhánh gen nào"}</p>
          </div>
          <div class="info-box"><h4>4 Ô Hành Động: 1 Đánh Thường + 3 Kỹ Năng Chủ Động</h4>
            <p style="font-size:11.5px; color:#94a3b8; margin-bottom:8px;">
              Chỉ kỹ năng từ <strong>bộ phận đã được cấy trong lúc Sinh Sản</strong> mới xuất hiện dưới đây. Nhiệm vụ hoàn thành chỉ cho Mẫu Phôi chờ cấy!
            </p>
            <label>Hiệu ứng Đánh Thường [1 / Chuột trái]
              <select id="selectBasicEffect" class="hybrid-select">
                ${allowedBasicEffects.map((o) => `<option value="${o.val}">${o.label}</option>`).join("")}
              </select>
            </label>
            ${[0, 1, 2]
              .map(
                (i) => `<label>Ô chủ động [${i + 2}]
              <select class="hybrid-select" data-active-slot="${i}">
                <option value="">-- Để trống --</option>
                ${skillOptions
                  .map(
                    (id) =>
                      `<option value="${id}" ${this.evo.equippedSkills[i] === id ? "selected" : ""}>${B.SKILLS[id]?.icon || "✨"} ${
                        B.SKILLS[id]?.name || id
                      }</option>`
                  )
                  .join("")}
              </select></label>`
              )
              .join("")}
            <p style="font-size:11.5px; color:#5eead4; margin-top:8px;">Muốn lưu thành Giống Lai Boss mới khi sinh sản, hãy gắn ít nhất 2 kỹ năng chủ động.</p>
          </div>
        </div>`;

        const basicSelect = body.querySelector("#selectBasicEffect");
        basicSelect.value = this.evo.basicEffect;
        basicSelect.addEventListener("change", () => {
          this.evo.basicEffect = basicSelect.value;
          this.evo.saveToStorage();
          this.updateAllUI();
        });
        body.querySelectorAll("[data-active-slot]").forEach((sel) =>
          sel.addEventListener("change", () => {
            this.evo.equipSkill(Number(sel.dataset.activeSlot), sel.value || null);
            this.scaleEnemyStats();
            this.updateAllUI();
            this.renderModalContent();
          })
        );
      } else if (this.activeModalTab === "genes") {
        body.innerHTML = `<div class="grid-2col">
          <div class="info-box"><h4>Kho Mẫu Phôi & Bộ Phận Cấy Ghép (15 Bộ Phận)</h4>
            <p style="font-size:11.5px; color:#cbd5e1;">Hoàn thành nhiệm vụ chỉ mở <strong>Mẫu Phôi</strong>. Về Tổ Nhà chọn <strong>Sinh Sản</strong> để cấy 1 mẫu lên đời con và mở khóa kỹ năng của nó.</p>
            ${Object.entries(parts)
              .map(([id, part]) => {
                const isGraftedNow = this.evo.equippedParts[part.group] === id;
                const hasBlueprint = this.evo.unlockedParts.includes(id);
                const badgeCls = isGraftedNow ? "badge-grafted" : hasBlueprint ? "badge-blueprint" : "badge-locked";
                const badgeTxt = isGraftedNow
                  ? "Đã cấy trên cơ thể"
                  : hasBlueprint
                  ? "Mẫu phôi • Chờ Sinh Sản"
                  : part.minThreatTier > 1
                  ? `Chưa có mẫu (Bậc ≥ ${part.minThreatTier})`
                  : "Chưa thu mẫu";
                const sb = part.statBonus || {};
                const statStr = [sb.hp ? `+${sb.hp} HP` : "", sb.atk ? `+${sb.atk} ATK` : "", sb.speed ? `+${sb.speed} Tốc` : ""]
                  .filter(Boolean)
                  .join(", ");
                return `<div class="hybrid-row">
                  <div>
                    <strong>${part.icon} ${part.name}</strong> <small style="color:#94a3b8;">[${groupLabels[part.group] || part.group}]</small><br/>
                    <span style="font-size:11px; color:#cbd5e1;">Nguồn: ${part.source}${statStr ? ` • ${statStr}` : ""}</span><br/>
                    <span style="font-size:11px; color:#5eead4;">Kỹ năng: ${part.skills.map((sk) => B.SKILLS[sk]?.name || sk).join(", ")}</span>
                  </div>
                  <span class="badge-status ${badgeCls}">${badgeTxt}</span>
                </div>`;
              })
              .join("")}
          </div>
          <div class="info-box"><h4>12 Nhánh Đột Biến Gen Bị Động (Điểm gen: ${this.evo.genePoints})</h4>
            <p style="font-size:11.5px; color:#cbd5e1;">Chỉ nâng được nhánh gen sau khi bạn đã từng <strong>cấy ít nhất 1 bộ phận thuộc họ gen đó khi Sinh Sản</strong>.</p>
            ${Object.entries(window.MUTATION_CATALOG)
              .map(([id, gene]) => {
                const level = this.evo.getMutationLevel(id);
                const cost = 2 + level * 2;
                const graftedOk = this.evo.hasGraftedGeneSource(gene.sourceGene);
                const canBuy = graftedOk && level < gene.maxLevel && this.evo.genePoints >= cost;
                const srcName = window.GENE_SOURCES?.[gene.sourceGene]?.name || gene.sourceGene;
                return `<div class="hybrid-row">
                  <div>
                    <strong>${gene.icon} ${gene.name}: ${level}/${gene.maxLevel}</strong><br/>
                    <span style="font-size:11px; color:#cbd5e1;">${gene.desc(Math.min(gene.maxLevel, level + 1))}</span><br/>
                    <span style="font-size:10.5px; color:${graftedOk ? "#6ee7b7" : "#fda4af"};">${
                      graftedOk ? `✓ Đã cấy họ ${srcName}` : `🔒 Cần cấy bộ phận họ [${srcName}] khi Sinh Sản`
                    }</span>
                  </div>
                  <button class="ui-btn btn-gene" data-upgrade-gene="${id}" ${!canBuy ? "disabled" : ""}>${
                    level >= gene.maxLevel ? "Tối đa" : `Nâng (${cost} ĐG)`
                  }</button>
                </div>`;
              })
              .join("")}
            <h4 style="margin-top:12px;">Giống Lai Thủ Lĩnh Đã Lưu (${this.evo.savedSpecies.length}/3)</h4>
            <p style="font-size:11.5px;">${
              this.evo.savedSpecies.map((s) => `${s.name} (${s.skills.length} chiêu)`).join(" • ") ||
              "Chưa có. Cần gắn ≥ 2 kỹ năng chủ động trước khi Sinh Sản."
            }</p>
          </div>
        </div>`;
        body.querySelectorAll("[data-upgrade-gene]").forEach((btn) =>
          btn.addEventListener("click", () => {
            if (!this.evo.upgradeGene(btn.dataset.upgradeGene)) {
              this.pushToast("Cần cấy bộ phận nguồn khi Sinh Sản và đủ Điểm Gen!", "#f59e0b");
            } else {
              this.syncPlayerStatsWithGrowth();
              this.scaleEnemyStats();
              this.updateAllUI();
              this.renderModalContent();
            }
          })
        );
      } else if (this.activeModalTab === "studio") {
        body.innerHTML = `
          <div class="grid-2col">
            <div class="info-box">
              <h4>Xuất / Nhập JSON Nhân Vật (Chuẩn Bone Animator Studio v23)</h4>
              <p style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                Gói JSON tuân thủ nghiêm ngặt schema <code>BoneAnimatorStudioWeb</code> v2 (đầy đủ 4 hướng <code>down/up/left/right</code>, <code>ZWorld 126..174</code>, 5 nhóm <code>GroupBlocks</code> loại trừ nhau <code>Head/Body/Wings/Tail/Weapon</code>, và đầy đủ khóa xương <code>{x, y, a, l, ease}</code>) mở trực tiếp được trên <code>Bone_Animator_Studio.html</code>.
              </p>
              <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:12px;">
                <button class="ui-btn btn-reproduce" id="btnExportStudioJson">⬇️ Tải JSON Loài Hiện Tại (${sp.name})</button>
                <label class="ui-btn btn-gene" style="cursor:pointer;">
                  📂 Nhập JSON Nhân Vật từ Studio
                  <input type="file" id="inputImportStudioJson" accept=".json" style="display:none;" />
                </label>
              </div>
              <div id="studioImportStatus" style="margin-top:10px; font-size:11.5px; color:#5eead4;"></div>
            </div>

            <div class="info-box">
              <h4>Đổi Seed Thế Giới & Kiểm Thử</h4>
              <div style="display:flex; gap:6px; margin-bottom:10px;">
                <input type="text" id="inputCustomSeed" placeholder="Nhập Seed mới (VD: EVO-TEST-99)" style="flex:1; background:#071118; color:#ecfeff; border:1px solid rgba(45,212,191,0.4); border-radius:6px; padding:5px 8px; font-size:12px;" />
                <button class="ui-btn" id="btnApplyCustomSeed">Đổi Seed</button>
              </div>
              <div style="font-size:11.5px; color:#cbd5e1; line-height:1.5;">
                • Nhấn phím <strong>F3</strong> để bật/tắt lớp Debug AI (hiển thị State, Kiên nhẫn, HP/ATK thực tế trên đầu quái).<br/>
                • Quần thể sinh vật được kiểm soát chặt: tối đa <strong>${B.FAUNA.populationCap}</strong> cá thể, quái tuần tra bị khóa dây xích lãnh thổ quanh tổ.
              </div>
            </div>
          </div>
        `;

        document.getElementById("btnExportStudioJson").addEventListener("click", () => {
          const pkg = this.animator.exportStudioPackage(this.evo.getPlayerGroupBlockVariants(), this.evo.speciesId);
          const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `species_${this.evo.speciesId}_studio.json`;
          a.click();
          URL.revokeObjectURL(url);
          this.pushToast(`Đã xuất file JSON chuẩn Studio v23 của [${sp.name}]!`, "#2dd4bf");
        });

        document.getElementById("inputImportStudioJson").addEventListener("change", (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result));
              this.animator.loadPackage(parsed, this.evo.speciesId);
              document.getElementById("studioImportStatus").textContent =
                `✓ Đã nạp gói JSON mới cho loài [${sp.name}] từ "${file.name}"!`;
              this.pushToast(`Đã cập nhật bộ xương loài [${sp.name}] từ Studio!`, "#2dd4bf");
            } catch (err) {
              document.getElementById("studioImportStatus").textContent = `❌ Lỗi JSON: ${err.message}`;
            }
          };
          reader.readAsText(file);
        });

        document.getElementById("btnApplyCustomSeed").addEventListener("click", () => {
          const val = document.getElementById("inputCustomSeed").value.trim();
          if (!val) return;
          this.evo.currentSeed = val;
          this.evo.saveToStorage();
          this.world.initWithSeed(val);
          this.initPlayerState();
          this.spawnAIFauna();
          this.updateAllUI();
          this.pushToast(`Đã tái tạo thế giới 3D theo Seed: ${val}`, "#5eead4");
        });
      }
    }

    loop(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      if (!this.openMenu) {
        this.update(dt);
      } else if (this.openMenu === "homeModal") {
        // Gentle scenic camera orbit while viewing the Main Menu
        this.camera.yaw += dt * 0.14;
        const m = this.evo.getGrowthMetrics();
        const camDist = this.camera.distance + m.bodyScale * 4.0;
        const horizDist = camDist * Math.cos(this.camera.pitch);
        const vertDist = camDist * Math.sin(this.camera.pitch);
        const focusY = this.player.y + 1.5;
        this.camera.x = this.player.x - Math.sin(this.camera.yaw) * horizDist;
        this.camera.z = this.player.z - Math.cos(this.camera.yaw) * horizDist;
        this.camera.y = focusY + vertDist;
      }
      this.render();

      requestAnimationFrame((t) => this.loop(t));
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    window.EVO_GAME = new EvoGeneSurvivalGame();
  });
})();
