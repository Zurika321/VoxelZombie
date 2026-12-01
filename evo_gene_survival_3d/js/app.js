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
      this.telegraphs = [];       // Windup telegraphs on ground before damage fires
      this.linearProjectiles = []; // Straight projectiles (Phun Độc, Phun Nọc)
      this.arcProjectiles = [];    // Parabolic boulders (Quăng Đá)
      this.groundZones = [];       // Toxic pools left by Phun Độc
      this.traps = [];             // Spore mines (Bẫy Bào Tử)
      this.particles = [];

      this.debugF3 = false;
      this.activeModalTab = "overview";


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

        // Status Effects & True Multi-frame Dash state
        poisonStacks: [], // Array of { dmgPerSec, remaining } up to maxStacks (3)
        poisonTickAcc: 0,
        slowTimer: 0,
        slowPct: 0,
        rootTimer: 0,
        stunTimer: 0,
        dashState: null, // { vx, vz, remaining, skillDef, hitSet }
      };

      this.telegraphs = [];
      this.linearProjectiles = [];
      this.arcProjectiles = [];
      this.groundZones = [];
      this.traps = [];
    }

    spawnAIFauna() {
      this.creatures = [];
      const rng = this.world.rng;
      const templates = window.AI_SPECIES_TEMPLATES.filter((t) => t.enabled !== false);
      this.world.nests.forEach((n, i) => {
        n.isHome = i === 0;
        n.owner = i === 0 ? 'Dòng lai của bạn' : ['Bọ cứng', 'Bọ cạp', 'Thú sừng'][i - 1];
      });

      for (let i = 0; i < 28; i++) {
        const tpl = templates[i % templates.length];
        const angle = rng() * Math.PI * 2;
        const dist = 18 + rng() * (this.world.WORLD_RADIUS - 28);
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        this.creatures.push(this.createAICreatureInstance(tpl, x, z, `ai_${i}`, rng));
      }
      const guards = ['armored_beetle', 'venom_stalker', 'horn_predator'].map(id => templates.find(t => t.speciesId === id));
      for (let i = 1; i < this.world.nests.length; i++) {
        const n = this.world.nests[i];
        const tpl = guards[(i - 1) % guards.length];
        const boss = this.createAICreatureInstance(tpl, n.x + 4, n.z + 2, `boss_${i}`, rng);
        boss.isBoss = true; boss.name = `Thủ lĩnh ${tpl.name}`;
        boss.maxHp = Math.round(boss.maxHp * 3.2); boss.hp = boss.maxHp;
        boss.atk = Math.round(boss.atk * 1.5); boss.scale = Math.min(1.6, boss.scale * 1.36);
        boss.diet = 'apex'; this.creatures.push(boss);
        for (let j = 0; j < 2; j++) {
          const guard = this.createAICreatureInstance(tpl, n.x - 3 + j * 4, n.z - 4, `guard_${i}_${j}`, rng);
          guard.nestId = n.id; this.creatures.push(guard);
        }
      }
      for (const [i, saved] of this.evo.savedSpecies.entries()) {
        const angle = 1.2 + i * 2.1, r = 32 + i * 16;
        let x = Math.cos(angle) * r, z = Math.sin(angle) * r;
        for (let attempt = 0; attempt < 14 && this.world.getTerrainHeight(x, z) <= this.world.WATER_LEVEL + .4; attempt++) {
          const a = angle + attempt * .36, d = r + attempt * 3;
          x = Math.cos(a) * d; z = Math.sin(a) * d;
        }
        const nest = { id: `saved_nest_${i}`, x, z, y: this.world.getTerrainHeight(x, z), name: `Tổ ${saved.name}`, owner: saved.name, isHome: false };
        this.world.nests.push(nest);
        const usable = saved.skills.find(id => B.SKILLS[id] && !['flight', 'heal'].includes(B.SKILLS[id].shape));
        const tpl = { ...guards[i % guards.length], speciesId: saved.id, rigSpeciesId: 'proto', name: saved.name, variants: { ...saved.variants, Weapon: 'Không Vũ Khí' }, specialSkillId: usable || null };
        const boss = this.createAICreatureInstance(tpl, x + 4, z + 1, `boss_saved_${i}`, rng);
        boss.isBoss = true; boss.name = `Thủ lĩnh ${saved.name}`;
        boss.maxHp = Math.round(boss.maxHp * (3 + Math.min(2, saved.bossLevel * .15))); boss.hp = boss.maxHp;
        boss.atk = Math.round(boss.atk * 1.5); boss.diet = 'apex'; boss.scale = Math.min(1.65, boss.scale * 1.3);
        this.creatures.push(boss);
        for (let j = 0; j < 2; j++) {
          const kin = this.createAICreatureInstance(tpl, x - 3 + j * 3, z - 4, `saved_kin_${i}_${j}`, rng);
          kin.nestId = nest.id; this.creatures.push(kin);
        }
      }
      // Home creatures share the player's current body, and do not attack their kin.
      const home = this.world.nests[0];
      if (home) for (let i = 0; i < 2; i++) {
        const tpl = { ...templates[0], name: 'Cùng dòng lai', rigSpeciesId: 'proto', variants: this.evo.getPlayerGroupBlockVariants(), diet: 'herbivore' };
        const ally = this.createAICreatureInstance(tpl, home.x + 2 + i * 3, home.z - 3, `home_kin_${i}`, rng);
        ally.isKin = true; ally.nestId = home.id; this.creatures.push(ally);
      }
      if (home) {
        const tpl = { ...templates[0], name: 'Thủ lĩnh dòng lai', rigSpeciesId: 'proto', variants: this.evo.getPlayerGroupBlockVariants(), diet: 'herbivore' };
        const boss = this.createAICreatureInstance(tpl, home.x - 4, home.z + 2, 'home_boss', rng);
        boss.isKin = true; boss.isBoss = true; boss.nestId = home.id;
        boss.maxHp *= 3; boss.hp = boss.maxHp; boss.scale *= 1.3;
        this.creatures.push(boss);
      }
    }

    createAICreatureInstance(tpl, x, z, id, rngFn = Math.random) {
      const y = this.world.getTerrainHeight(x, z);
      const sizeVar = Number((tpl.baseScale * (0.92 + rngFn() * 0.2)).toFixed(2));
      const maxHp = Math.round(tpl.baseHp * (0.92 + rngFn() * 0.2));

      const pBase = B.AI_PURSUIT.patienceMax[tpl.diet] || 8.0;
      const [pMin, pMax] = B.AI_PURSUIT.patienceRandomRange;
      const pMult = pMin + rngFn() * (pMax - pMin);
      const patienceMax = Number((pBase * pMult).toFixed(2));

      return {
        id,
        isPlayer: false,
        speciesId: tpl.speciesId,
        rigSpeciesId: tpl.rigSpeciesId || "proto",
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
        speed: tpl.speed,
        isFlier: !!tpl.isFlier,
        flightAltitude: tpl.isFlier ? 2.5 : 0,
        epDrop: tpl.epDrop,
        geneDrop: tpl.geneDrop,
        specialSkillId: tpl.specialSkillId || null,
        variants: { ...tpl.variants },
        tint: tpl.tint,
        animName: "Idle",
        animFrame: Math.floor(rngFn() * 12),
        animTimer: 0,
        actionLockTimer: 0,

        // Step 2: Finite Pursuit State Machine
        // States: 'wander' | 'forage' | 'alert' | 'chase' | 'panting' | 'disengage' | 'recover' | 'flee'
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
        specialSkillCd: 2.0 + rngFn() * 2.0,

        // Status Effects & Dash
        poisonStacks: [],
        poisonTickAcc: 0,
        slowTimer: 0,
        slowPct: 0,
        rootTimer: 0,
        stunTimer: 0,
        dashState: null,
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
      this.player.basicAttackCd = skillDef.cooldown;
      this.queueSkillWithWindup(this.player, skillDef, m.baseAtk, m.bodyScale);

      // Harvest food node if standing right on top of one
      this.checkFoodHarvest(3.6);
    }

    /**
     * Slots 2, 3, 4: skills unlocked from donor body parts and equipped in profile.
     */
    useActiveSkillSlot(slotIdx) {
      if (this.openMenu || this.player.isDead || this.player.stunTimer > 0) return;
      const skillId = this.evo.equippedSkills[slotIdx];
      if (!skillId) {
        this.pushToast(
          `Ô ${slotIdx + 2} chưa gắn kỹ năng. Hoàn thành nhiệm vụ săn rồi chọn trong Hồ sơ sinh vật.`,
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

      if (skillDef.shape === "dash_capsule" && this.player.rootTimer > 0) {
        this.pushToast("Đang bị Trói Chân, không thể dùng kỹ năng lướt (Dash)!", "#f43f5e");
        return;
      }

      this.player.stamina -= skillDef.staminaCost;
      this.player.skillCooldowns[skillId] = skillDef.cooldown;
      if (skillDef.shape === 'flight') { this.toggleFlight(); this.updateAllUI(); return; }
      if (skillDef.shape === 'heal') {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * .25));
        this.pushToast('Tái sinh: hồi 25% HP'); this.updateAllUI(); return;
      }

      const m = this.evo.getGrowthMetrics();
      this.queueSkillWithWindup(this.player, skillDef, m.baseAtk, m.bodyScale);
    }

    /**
     * Queues a windup telegraph on the ground before executing the skill payload.
     * Both Player (`windup 0.12-0.50s`) and AI creatures (`windup 0.50-0.70s`) use this exact pipeline.
     */
    queueSkillWithWindup(caster, skillDef, baseAtk, casterScale = 1.0) {
      caster.animName = skillDef.anim || "Attack";
      caster.animFrame = 0;
      caster.actionLockTimer = Math.max(0.35, (skillDef.windup || 0.15) + 0.22);

      const yaw = caster.facingYaw;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);

      // Compute target landing point for arc_projectile ("Quăng Đá") during windup so telegraph ring shows landing spot
      let targetLanding = null;
      if (skillDef.shape === "arc_projectile") {
        let bestTarget = null;
        let bestDist = Infinity;
        const pool = caster.isPlayer ? this.creatures : [this.player];
        for (const t of pool) {
          if (t.isDead) continue;
          const d = Math.hypot(t.x - caster.x, t.z - caster.z);
          if (d <= skillDef.maxRange && CS.hitCone(caster, yaw, skillDef.maxRange, skillDef.searchConeDeg, t, 0.5)) {
            if (d < bestDist) {
              bestDist = d;
              bestTarget = t;
            }
          }
        }
        if (bestTarget) {
          targetLanding = { x: bestTarget.x, z: bestTarget.z };
        } else {
          const defR = skillDef.defaultRange || 14.0;
          targetLanding = { x: caster.x + fx * defR, z: caster.z + fz * defR };
        }
        this.clampToWorldBounds(targetLanding);
      }

      const effRange = (skillDef.baseRange || skillDef.range || skillDef.dashDistance || 5.0) +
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
        remaining: skillDef.windup || 0.15,
        totalWindup: Math.max(0.05, skillDef.windup || 0.15),
      });
    }

    /**
     * Executes a telegraph once its `remaining` windup timer reaches 0.
     */
    executeTelegraphPayload(tg) {
      const { caster, skillDef, baseAtk, casterScale } = tg;
      if (!caster || caster.isDead || caster.hp <= 0 || caster.stunTimer > 0) return;

      // Refresh origin/yaw for melee/dash/projectile from current caster position (except pre-aimed landing)
      const origin = { x: caster.x, z: caster.z };
      const yaw = tg.yaw;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const rawDmg = Math.round(baseAtk * (skillDef.atkMult || 1.0));
      const targets = caster.isPlayer ? this.creatures.slice() : [this.player];

      if (skillDef.shape === "cone") {
        const range = tg.effRange;
        for (const t of targets) {
          if (t.isDead || t.hp <= 0) continue;
          const tRad = (t.scale || 1.0) * 0.7;
          if (CS.hitCone(origin, yaw, range, skillDef.angleDeg, t, tRad)) {
            this.applyHitToTarget(caster, t, rawDmg, skillDef, yaw);
          }
        }
      } else if (skillDef.shape === "circle") {
        const radius = skillDef.radius || 6.0;
        for (const t of targets) {
          if (t.isDead || t.hp <= 0) continue;
          const tRad = (t.scale || 1.0) * 0.7;
          if (CS.hitCircle(origin, radius, t, tRad)) {
            this.applyHitToTarget(caster, t, rawDmg, skillDef, Math.atan2(t.x - origin.x, t.z - origin.z));
          }
        }
        this.particles.push({
          x: origin.x,
          y: this.world.getTerrainHeight(origin.x, origin.z) + 0.5,
          z: origin.z,
          color: "#f59e0b",
          radius,
          life: 0.4,
          maxLife: 0.4,
        });
      } else if (skillDef.shape === "linear_projectile") {
        // Use muzzle direction offset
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
          color: "#a3e635",
        });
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
          duration: skillDef.flightDuration || 0.9,
          arcHeight: 7.5,
          explosionRadius: skillDef.explosionRadius || 3.0,
          dmg: rawDmg,
        });
      } else if (skillDef.shape === "trap") {
        // Enforce maxTraps per owner (remove oldest if exceeding maxTraps)
        const myTraps = this.traps.filter((tr) => tr.caster === caster);
        if (myTraps.length >= (skillDef.maxTraps || 2)) {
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
          armTimer: skillDef.armDelay || 0.8,
          life: skillDef.duration || 20.0,
          radius: skillDef.triggerRadius || 2.5,
          dmg: rawDmg,
        });
        if (caster.isPlayer) {
          this.pushToast("Đã đặt Bẫy Bào Tử (Kích hoạt sau 0.8s, tối đa 2 bẫy)!", "#a3e635");
        }
      } else if (skillDef.shape === "dash_capsule") {
        // Start True Multi-Frame Dash (no instant teleport!)
        const spd = skillDef.dashSpeed || 28.0;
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

    /**
     * Applies damage and status effects (poison stacks, slow, root, stun, knockback, lifesteal, thorn reflect, AI patience bonus)
     */
    applyHitToTarget(attacker, target, rawDmg, skillDef, hitYaw) {
      if (!target || target.isDead || target.hp <= 0 || (attacker.isPlayer && target.isKin)) return;

      let finalDmg = rawDmg;

      if (target.isPlayer) {
        const passives = this.evo.getPassiveBonuses();
        const physRed = Math.min(75, passives.physDamageReductionPct);
        finalDmg = Math.max(1, Math.round(finalDmg * (1 - physRed / 100)));
        target.hp -= finalDmg;
        target.lastDamagedAt = this.simTime;
        target.hurtFlashTimer = 0.25;

        // Thorn Hide reflection (`thorn_hide` on armor species)
        if (passives.thornReflectPct > 0 && attacker && !attacker.isPlayer && (skillDef.shape === "cone" || skillDef.shape === "dash_capsule")) {
          const reflectDmg = Math.max(1, Math.round((rawDmg * passives.thornReflectPct) / 100));
          this.damageAICreature(attacker, reflectDmg);
        }

        // AI gains +1.5s patience when landing a hit on player
        if (attacker && !attacker.isPlayer) {
          this.boostAIPatienceOnCombat(attacker);
          if (attacker.poisonAtk > 0) {
            this.addPoisonStack(target, attacker.poisonAtk, B.STATUS.poisonDuration);
          }
        }
      } else {
        // Target is an AI creature
        this.damageAICreature(target, finalDmg);

        if (attacker && attacker.isPlayer) {
          // Player Lifesteal (`blood_drain`)
          const passives = this.evo.getPassiveBonuses();
          if (passives.lifestealPct > 0) {
            const heal = Math.max(1, Math.round((finalDmg * passives.lifestealPct) / 100));
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
          }

          // AI Reaction when hit by Player:
          // - Omnivore (e.g. armored_beetle) counter-attacks when provoked!
          // - If in recover (20s), re-aggros with 50% patience!
          // - If already chasing, boosts patience by +1.5s (up to 1.3x max).
          this.onAICreatureDamagedByPlayer(target);
        }
      }

      // Apply Status Effects from skillDef
      if (skillDef.addPoisonStacks) {
        const pDmg = skillDef.poisonDmgPerSec || B.STATUS.poisonBaseDmgPerStack;
        const pDur = skillDef.poisonDuration || B.STATUS.poisonDuration;
        this.addPoisonStack(target, pDmg, pDur);
      }

      if (skillDef.slowPct && skillDef.slowDuration) {
        target.slowPct = Math.max(target.slowPct || 0, skillDef.slowPct);
        target.slowTimer = Math.max(target.slowTimer || 0, skillDef.slowDuration);
      }

      if (skillDef.rootDuration) {
        target.rootTimer = Math.max(target.rootTimer || 0, skillDef.rootDuration);
      }

      if (skillDef.stunDuration) {
        target.stunTimer = Math.max(target.stunTimer || 0, skillDef.stunDuration);
      }

      // Knockback (respects knockback immunity during armor_dash)
      const isKnockbackImmune = target.dashState && target.dashState.skillDef?.knockbackImmune;
      if (!isKnockbackImmune) {
        if (skillDef.knockbackDist) {
          target.x += Math.sin(hitYaw) * skillDef.knockbackDist;
          target.z += Math.cos(hitYaw) * skillDef.knockbackDist;
          this.clampToWorldBounds(target);
        } else if (skillDef.sideKnockbackDist) {
          // Lateral push perpendicular to dash line
          const sideSign = (target.x - attacker.x) * Math.cos(hitYaw) - (target.z - attacker.z) * Math.sin(hitYaw) >= 0 ? 1 : -1;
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
        // Refresh shortest duration stack
        target.poisonStacks.sort((a, b) => a.remaining - b.remaining);
        target.poisonStacks[0] = { dmgPerSec: Math.max(target.poisonStacks[0].dmgPerSec, dmgPerSec), remaining: duration };
      }
    }

    spawnPoisonGroundZone(caster, x, z, skillDef) {
      this.groundZones.push({
        caster,
        x,
        y: this.world.getTerrainHeight(x, z),
        z,
        radius: skillDef.zoneRadius || 3.2,
        remaining: skillDef.zoneDuration || 4.0,
        tickInterval: skillDef.zoneTickInterval || 0.5,
        tickAcc: 0,
        tickDamage: skillDef.zoneTickDamage || 6,
        slowPct: skillDef.zoneSlowPct || 25,
        slowDuration: skillDef.zoneSlowDuration || 1.2,
        color: "rgba(163, 230, 53, 0.35)",
      });
    }

    // =========================================================================
    // STEP 2: FINITE AI PURSUIT STATE MACHINE (No Infinite Chasing!)
    // =========================================================================

    boostAIPatienceOnCombat(c) {
      const cap = c.patienceMax * B.AI_PURSUIT.patienceMaxCapMult;
      c.patience = Math.min(cap, c.patience + B.AI_PURSUIT.patienceHitBonus);
    }

    onAICreatureDamagedByPlayer(c) {
      if (!c || c.hp <= 0 || c.isKin) return;
      c.provokedByPlayer = true;

      if (c.hp / c.maxHp < B.AI_PURSUIT.lowHpFleeThreshold) {
        c.aiState = "flee";
        c.stateTimer = B.AI_PURSUIT.fleeDuration;
        return;
      }

      if (c.aiState === "recover") {
        // Re-aggro during 20s recover with only 50% patience
        c.aiState = "chase";
        c.patience = c.patienceMax * B.AI_PURSUIT.recoverHitPatienceRatio;
        c.chaseOrigin = { x: c.x, z: c.z };
      } else if (c.aiState === "chase") {
        this.boostAIPatienceOnCombat(c);
      } else if (c.diet === "omnivore" || c.diet === "carnivore" || c.diet === "apex") {
        c.aiState = "alert";
        c.stateTimer = B.AI_PURSUIT.alertDuration;
        c.patience = c.patienceMax;
        c.chaseOrigin = { x: c.x, z: c.z };
      }
    }

    enterAIDisengage(c) {
      c.aiState = "disengage";
      c.stateTimer = 1.8;
      c.provokedByPlayer = false;
    }

    updateAIEcosystem(dt, playerMetrics) {
      const now = this.simTime;
      const P = B.AI_PURSUIT;

      // Maintain ecosystem population
      const enabledTemplates = window.AI_SPECIES_TEMPLATES.filter((t) => t.enabled !== false);
      if (this.creatures.length < 18 && Math.random() < dt * 0.45) {
        const tpl = enabledTemplates[Math.floor(this.world.rng() * enabledTemplates.length)];
        const angle = this.world.rng() * Math.PI * 2;
        const dist = 36 + this.world.rng() * (this.world.WORLD_RADIUS - 44);
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        this.creatures.push(
          this.createAICreatureInstance(tpl, x, z, `ai_${Date.now()}_${Math.floor(Math.random() * 999)}`, this.world.rng)
        );
      }

      for (let i = this.creatures.length - 1; i >= 0; i--) {
        const c = this.creatures[i];
        if (c.isKin) {
          const nest = this.world.nests.find(n => n.id === c.nestId);
          if (nest) {
            const d = Math.hypot(c.x - nest.x, c.z - nest.z);
            if (d > 9) { c.x += (nest.x - c.x) / d * Math.min(d - 9, dt * c.speed); c.z += (nest.z - c.z) / d * Math.min(d - 9, dt * c.speed); }
          }
          c.animName = 'Idle'; c.animFrame = (c.animFrame + dt * 8) % 12;
          continue;
        }
        if (!c) continue;

        // 1. Update Status Effects & Dash on AI creature
        this.updateEntityStatusAndDash(c, dt);
        if (c.hp <= 0) continue;

        if (c.attackCd > 0) c.attackCd = Math.max(0, c.attackCd - dt);
        if (c.specialSkillCd > 0) c.specialSkillCd = Math.max(0, c.specialSkillCd - dt);
        if (c.actionLockTimer > 0) c.actionLockTimer = Math.max(0, c.actionLockTimer - dt);

        if (c.stunTimer > 0) {
          c.animName = "Hurt";
          continue;
        }
        if (c.dashState) {
          continue; // Handled by updateEntityStatusAndDash
        }

        // Low HP (< 30%) triggers Flee for 8s then Recover
        if (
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

        // Regenerate chaseStamina when not actively chasing
        if (c.aiState !== "chase") {
          c.chaseStamina = Math.min(c.chaseStaminaMax, c.chaseStamina + P.staminaRegenPerSec * dt);
        }

        // STATE MACHINE: wander/forage -> alert (0.6s) -> chase -> panting / disengage -> recover (20s)
        if (c.aiState === "alert") {
          // Stand and roar for 0.6s facing player before chasing
          c.facingYaw = Math.atan2(this.player.x - c.x, this.player.z - c.z);
          c.animName = "Idle";
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            c.aiState = "chase";
            c.chaseOrigin = { x: c.x, z: c.z };
            if (c.patience <= 0) c.patience = c.patienceMax;
          }
        } else if (c.aiState === "panting") {
          // Out of chase stamina: pant for 3s (stands still, cannot attack), then disengage -> recover
          c.animName = "Idle";
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            this.enterAIDisengage(c);
          }
        } else if (c.aiState === "disengage") {
          // Turn back toward chaseOrigin briefly then enter 20s recover
          c.stateTimer -= dt;
          const dx = c.chaseOrigin.x - c.x;
          const dz = c.chaseOrigin.z - c.z;
          const d = Math.hypot(dx, dz);
          if (d > 1.0 && canMove) {
            const spd = c.speed * P.wanderSpeedMult * slowMult;
            c.x += (dx / d) * spd * dt;
            c.z += (dz / d) * spd * dt;
            c.facingYaw = Math.atan2(dx, dz);
            c.animName = "Walk";
          }
          if (c.stateTimer <= 0) {
            c.aiState = "recover";
            c.stateTimer = P.recoverDuration; // 20s recover immunity to normal aggro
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
          // Drain patience (1/s) and chase stamina (14/s)
          c.patience -= dt;
          c.chaseStamina -= P.staminaDrainPerSec * dt;

          const distFromOrigin = Math.hypot(c.x - c.chaseOrigin.x, c.z - c.chaseOrigin.z);
          const lostByFlight = !c.isFlier && this.player.flightAltitude >= P.ignoreFlightAltitude;

          if (c.chaseStamina <= 0) {
            c.chaseStamina = 0;
            c.aiState = "panting";
            c.stateTimer = P.pantDuration; // 3s panting
          } else if (
            c.patience <= 0 ||
            distToPlayer > P.loseTrackRadius ||
            distFromOrigin > P.maxChaseDistanceFromOrigin ||
            lostByFlight
          ) {
            this.enterAIDisengage(c);
          } else {
            // Chase and execute special skill or melee cone telegraph
            c.facingYaw = Math.atan2(this.player.x - c.x, this.player.z - c.z);

            let usedSpecial = false;
            if (c.specialSkillId && c.specialSkillCd <= 0 && c.actionLockTimer <= 0) {
              const sk = B.SKILLS[c.specialSkillId];
              if (c.specialSkillId === "enemy_venom_spit" && distToPlayer >= sk.minDist && distToPlayer <= sk.maxDist) {
                c.specialSkillCd = sk.cooldown;
                this.queueSkillWithWindup(c, sk, c.atk, c.scale);
                usedSpecial = true;
              } else if (c.specialSkillId === "enemy_armor_charge" && distToPlayer >= 3.5 && distToPlayer <= sk.dashDistance) {
                c.specialSkillCd = sk.cooldown;
                this.queueSkillWithWindup(c, sk, c.atk, c.scale);
                usedSpecial = true;
              } else if (c.specialSkillId !== 'enemy_venom_spit' && c.specialSkillId !== 'enemy_armor_charge' && sk && distToPlayer <= (sk.maxRange || sk.range || sk.dashDistance || sk.baseRange || sk.radius || 7)) {
                c.specialSkillCd = sk.cooldown;
                this.queueSkillWithWindup(c, sk, c.atk, c.scale);
                usedSpecial = true;
              }
            }

            if (!usedSpecial) {
              const meleeSk = B.SKILLS.enemy_melee_cone;
              const meleeRange = meleeSk.baseRange + c.scale * 0.6;
              if (distToPlayer <= meleeRange && c.attackCd <= 0 && c.actionLockTimer <= 0) {
                c.attackCd = meleeSk.cooldown;
                this.queueSkillWithWindup(c, meleeSk, c.atk, c.scale);
              } else if (distToPlayer > meleeRange * 0.8 && canMove) {
                const spd = c.speed * P.chaseSpeedMult * slowMult;
                const dx = this.player.x - c.x;
                const dz = this.player.z - c.z;
                c.x += (dx / distToPlayer) * spd * dt;
                c.z += (dz / distToPlayer) * spd * dt;
                this.clampToWorldBounds(c);
                c.animName = "Walk";
              } else {
                c.animName = "Idle";
              }
            }
          }
        } else {
          // 'wander' or 'forage'
          // Only carnivore & apex proactively aggro within 22m; omnivore only counter-attacks when hit!
          if (
            (c.diet === "carnivore" || c.diet === "apex") &&
            distToPlayer <= P.aggroRadius &&
            (c.isFlier || this.player.flightAltitude < P.ignoreFlightAltitude)
          ) {
            c.aiState = "alert";
            c.stateTimer = P.alertDuration; // 0.6s roar
            c.patience = c.patienceMax;
            c.chaseOrigin = { x: c.x, z: c.z };
          } else if (c.diet === "herbivore" && distToPlayer < 13 && playerMetrics.bodyScale >= c.scale) {
            c.aiState = "flee";
            c.stateTimer = 4.0;
          } else {
            this.stepAIWanderOrForage(c, dt, slowMult, canMove, true);
          }
        }

        c.y = this.world.getTerrainHeight(c.x, c.z);

        // Advance AI sprite animation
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
      if (c.aiTimer <= 0 || !c.targetPos) {
        c.aiTimer = 2.0 + Math.random() * 2.5;
        let nearestFood = null;
        let bestDist = 24;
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
          c.targetPos = { x: c.x + Math.sin(a) * 14, z: c.z + Math.cos(a) * 14 };
        }
      }

      const dx = c.targetPos.x - c.x;
      const dz = c.targetPos.z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.6 && canMove) {
        const spd = c.speed * B.AI_PURSUIT.wanderSpeedMult * slowMult;
        c.x += (dx / dist) * spd * dt;
        c.z += (dz / dist) * spd * dt;
        this.clampToWorldBounds(c);
        c.facingYaw = Math.atan2(dx, dz);
        c.animName = "Walk";
      } else {
        c.animName = "Idle";
        if (c.targetPos?.foodRef && c.targetPos.foodRef.depletedUntil <= now) {
          c.targetPos.foodRef.depletedUntil = now + 22;
          c.hp = Math.min(c.maxHp, c.hp + 14);
          c.targetPos = null;
        }
      }
    }

    /**
     * Updates Poison Stacks (with `venom_chain` spreading!), Slow, Root, Stun, and True Multi-Frame Dash
     */
    updateEntityStatusAndDash(ent, dt) {
      if (ent.slowTimer > 0) {
        ent.slowTimer = Math.max(0, ent.slowTimer - dt);
        if (ent.slowTimer <= 0) ent.slowPct = 0;
      }
      if (ent.rootTimer > 0) ent.rootTimer = Math.max(0, ent.rootTimer - dt);
      if (ent.stunTimer > 0) ent.stunTimer = Math.max(0, ent.stunTimer - dt);

      // Poison Stacks tick every 0.5s
      if (ent.poisonStacks && ent.poisonStacks.length > 0) {
        for (let i = ent.poisonStacks.length - 1; i >= 0; i--) {
          ent.poisonStacks[i].remaining -= dt;
          if (ent.poisonStacks[i].remaining <= 0) {
            ent.poisonStacks.splice(i, 1);
          }
        }
        ent.poisonTickAcc = (ent.poisonTickAcc || 0) + dt;
        const tickInt = B.STATUS.poisonTickInterval || 0.5;
        if (ent.poisonTickAcc >= tickInt && ent.poisonStacks.length > 0) {
          ent.poisonTickAcc -= tickInt;
          const totalDps = ent.poisonStacks.reduce((s, st) => s + st.dmgPerSec, 0);
          let tickDmg = totalDps * tickInt;

          if (ent.isPlayer) {
            const passives = this.evo.getPassiveBonuses();
            const resistMult = Math.max(0, 1 - passives.poisonResistPct / 100);
            ent.hp -= tickDmg * resistMult;
            if (ent.hp <= 0) {
              this.handlePlayerDeath("Trúng nọc độc");
              return;
            }
          } else {
            this.damageAICreature(ent, tickDmg);
            // Mutation `venom_chain` (Độc Lan Truyền): jumps to up to `level` targets within 6m
            const passives = this.evo.getPassiveBonuses();
            if (passives.venomChainTargets > 0) {
              let jumped = 0;
              for (const other of this.creatures) {
                if (other !== ent && other.hp > 0 && (!other.poisonStacks || other.poisonStacks.length === 0)) {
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

      // True Multi-Frame Dash (`hitCapsule` along step p0 -> p1, hitting each target once)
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
      for (const reward of this.missions.advance(c.isBoss ? 'boss' : 'kill', c.isBoss ? 'boss' : c.speciesId)) this.pushToast(`Nhiệm vụ: ${reward}`, '#a3e635');
      this.renderMissionPanel();
      this.player.hunger = Math.min(this.player.maxHunger, this.player.hunger + 30);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 16);

      const cellSize = B.GROWTH.antiFarmCellSize || 22;
      const cellX = Math.floor(c.x / cellSize);
      const cellZ = Math.floor(c.z / cellSize);
      const sig = `hunt_${c.speciesId}_${cellX}_${cellZ}`;
      const geneRes = this.evo.addGeneSampleWithAntiFarm(c.geneDrop, sig, 1);

      let msg = `Hạ gục [${c.name}]: +${epGain} EP`;
      if (geneRes.antiFarmBlocked) {
        msg += ` | (Ô 22m này đã cạn mẫu gen ${c.name}!)`;
      } else if (geneRes.addedSamples > 0) {
        msg += ` | +1 ${geneRes.geneName} (Hiện có: ${geneRes.totalForGene})`;
      }

      this.pushToast(msg, "#34d399");
      this.evo.saveToStorage();
      this.syncPlayerStatsWithGrowth();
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
          for (const reward of this.missions.advance('harvest', 'food')) this.pushToast(`Nhiệm vụ: ${reward}`, '#a3e635');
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
    // Reproduction resets evolution; death retains 80% of evolution.
    // =========================================================================

    openReproductionModal() {
      if (this.openMenu || this.player.isDead) return;
      const state = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);
      if (!state.canReproduce) { this.pushToast(`Chưa thể sinh sản: ${state.missingText}`, '#f59e0b'); return; }
      this.renderReproductionModal();
      this.setMenu('reproModal');
    }

    renderReproductionModal() {
      const body = document.getElementById('reproModalBody');
      const active = this.evo.equippedSkills.filter(Boolean).length;
      body.innerHTML = `<div class="info-box">
        <h4>Sinh sản cá thể lai của bạn</h4>
        <p>Thế hệ mới ở seed mới. EP hiện tại ${this.evo.getTotalEP()} về 0.
        Giữ nguyên bộ phận, nhánh gen và điểm gen; mỗi lần sinh sản cộng chỉ số gốc (tối đa 50%).</p>
        <p>${active >= 2 ? `Có ${active} kỹ năng chủ động: dòng lai này được lưu thành loài mới. Chỉ giữ 3 loài gần nhất.` : `Mới có ${active}/2 kỹ năng chủ động: sinh sản vẫn được nhưng đời này chưa lưu thành loài mới.`}</p>
        <button id="btnConfirmHybridBreed" class="ui-btn btn-reproduce">Xác nhận sinh sản</button>
      </div>`;
      document.getElementById('btnConfirmHybridBreed').addEventListener('click', () => {
        const state = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);
        if (!state.canReproduce) { this.setMenu(null); this.pushToast(`Chưa thể sinh sản: ${state.missingText}`); return; }
        const result = this.evo.breedHybrid();
        this.setMenu(null);
        this.world.initWithSeed(result.newSeed);
        this.initPlayerState(); this.spawnAIFauna();
        this.missions = new window.HybridMissions(this.evo);
        this.updateAllUI(); this.renderMissionPanel();
        this.pushToast(`Thế hệ #${result.generation}: EP về 0, chỉ số sinh sản +${result.newBonus}%. ${result.archived ? 'Giống lai đã được lưu và tạo tổ.' : 'Chưa lưu loài: cần 2 kỹ năng chủ động.'}`, '#2dd4bf');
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
        `Tử vong (${causeText})! Mất 20% EP (-${res.epLost} EP) & mất ${res.lostSamplesCount} mẫu gen chưa giải mã. Giữ 80% EP (${res.epInherited} EP), loài [${this.evo.getCurrentSpecies().name}] & ${res.keptMutCount} đột biến đã truyền!`,
        "#f43f5e"
      );

      this.player.respawnAt = this.simTime + 1.05;
    }

    resetAllProgress() {
      localStorage.removeItem(this.evo.STORAGE_KEY);
      localStorage.removeItem(this.evo.LEGACY_KEY_V1);
      this.evo.resetToFreshLineage();
      this.world.initWithSeed(this.evo.currentSeed);
      this.initPlayerState();
      this.spawnAIFauna();
      this.missions = new window.HybridMissions(this.evo);
      this.updateAllUI();
      this.renderMissionPanel();
      this.pushToast("Đã khởi tạo lại toàn bộ dòng giống về Thế hệ #1 (Nguyên Thuỷ)!", "#38bdf8");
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

      // Player Movement (blocked if stunned, rooted, or currently mid-dash)
      if (!this.player.dashState && this.player.stunTimer <= 0 && this.player.rootTimer <= 0) {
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
      if (this.camlockEnabled && !this.player.dashState) {
        this.player.facingYaw = this.camera.yaw;
      }

      if (this.player.isFlying) {
        const target = 6.5 * biome.windLift * weather.flightLiftMult;
        this.player.flightAltitude += (target - this.player.flightAltitude) * Math.min(1, 4 * dt);
        this.player.stamina = Math.max(0, this.player.stamina - 7.5 * (weather.id === "thermal_gale" ? 0.7 : 1) * dt);
        if (this.player.stamina === 0) this.player.isFlying = false;
      } else {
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
        // Follow caster position during windup for melee cone/circle/dash
        if (tg.caster && !tg.caster.isDead && tg.skillDef.shape !== "arc_projectile") {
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
          if (!t || t.isDead || t.hp <= 0) continue;
          const tRad = (t.scale || 1.0) * 0.65;
          if (CS.hitCircle(p, p.radius, t, tRad)) {
            hitTarget = t;
            break;
          }
        }

        if (hitTarget) {
          this.applyHitToTarget(p.caster, hitTarget, p.dmg, p.skillDef, Math.atan2(p.vx, p.vz));
          if (p.skillDef.zoneRadius) {
            this.spawnPoisonGroundZone(p.caster, p.x, p.z, p.skillDef);
          }
          this.linearProjectiles.splice(i, 1);
        } else if (p.traveled >= p.maxRange) {
          if (p.skillDef.zoneRadius) {
            this.spawnPoisonGroundZone(p.caster, p.x, p.z, p.skillDef);
          }
          this.linearProjectiles.splice(i, 1);
        }
      }

      // 3. Update Parabolic Arc Projectiles (`arcProjectiles` — Quăng Đá)
      for (let i = this.arcProjectiles.length - 1; i >= 0; i--) {
        const ap = this.arcProjectiles[i];
        ap.elapsed += dt;
        const t = Math.min(1, ap.elapsed / ap.duration);
        ap.x = ap.startX + (ap.endX - ap.startX) * t;
        ap.z = ap.startZ + (ap.endZ - ap.startZ) * t;
        const baseY = ap.startY + (ap.endY - ap.startY) * t;
        ap.y = baseY + 4 * ap.arcHeight * t * (1 - t);

        if (t >= 1) {
          // Explode AoE at landing spot
          const pool = ap.caster.isPlayer ? this.creatures.slice() : [this.player];
          for (const target of pool) {
            if (!target || target.isDead || target.hp <= 0) continue;
            const tRad = (target.scale || 1.0) * 0.65;
            if (CS.hitCircle({ x: ap.endX, z: ap.endZ }, ap.explosionRadius, target, tRad)) {
              this.applyHitToTarget(ap.caster, target, ap.dmg, ap.skillDef, 0);
            }
          }
          this.particles.push({
            x: ap.endX,
            y: ap.endY + 0.5,
            z: ap.endZ,
            color: "#d97706",
            radius: ap.explosionRadius,
            life: 0.45,
            maxLife: 0.45,
          });
          this.arcProjectiles.splice(i, 1);
        }
      }

      // 4. Update Ground Zones (`groundZones` — Vùng Độc)
      for (let i = this.groundZones.length - 1; i >= 0; i--) {
        const gz = this.groundZones[i];
        gz.remaining -= dt;
        gz.tickAcc += dt;

        const pool = gz.caster.isPlayer ? this.creatures.slice() : [this.player];
        // Continuous slow while inside zone
        for (const t of pool) {
          if (!t || t.isDead || t.hp <= 0) continue;
          if (CS.hitCircle(gz, gz.radius, t, (t.scale || 1.0) * 0.5)) {
            t.slowPct = Math.max(t.slowPct || 0, gz.slowPct);
            t.slowTimer = Math.max(t.slowTimer || 0, gz.slowDuration);
          }
        }

        if (gz.tickAcc >= gz.tickInterval) {
          gz.tickAcc -= gz.tickInterval;
          for (const t of pool) {
            if (!t || t.isDead || t.hp <= 0) continue;
            if (CS.hitCircle(gz, gz.radius, t, (t.scale || 1.0) * 0.5)) {
              if (t.isPlayer) {
                const resistMult = Math.max(0, 1 - passives.poisonResistPct / 100);
                t.hp -= gz.tickDamage * resistMult;
                t.lastDamagedAt = this.simTime;
                if (t.hp <= 0) this.handlePlayerDeath("Trúng vùng độc");
              } else {
                this.damageAICreature(t, gz.tickDamage);
                this.addPoisonStack(t, B.STATUS.poisonBaseDmgPerStack, 3.0);
              }
            }
          }
        }

        if (gz.remaining <= 0) {
          this.groundZones.splice(i, 1);
        }
      }

      // 5. Update Traps (`traps` — Bẫy Bào Tử)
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
          if (!t || t.isDead || t.hp <= 0) continue;
          if (CS.hitCircle(tr, tr.radius, t, (t.scale || 1.0) * 0.5)) {
            triggered = true;
            break;
          }
        }

        if (triggered) {
          for (const t of pool) {
            if (!t || t.isDead || t.hp <= 0) continue;
            if (CS.hitCircle(tr, tr.radius * 1.15, t, (t.scale || 1.0) * 0.5)) {
              this.applyHitToTarget(tr.caster, t, tr.dmg, tr.skillDef, 0);
            }
          }
          this.particles.push({
            x: tr.x,
            y: tr.y + 0.6,
            z: tr.z,
            color: "#a3e635",
            radius: tr.radius * 1.2,
            life: 0.45,
            maxLife: 0.45,
          });
          this.traps.splice(i, 1);
        }
      }

      // 6. Update Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        this.particles[i].life -= dt;
        if (this.particles[i].life <= 0) this.particles.splice(i, 1);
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
      // 1. Draw Active Ground Zones (`Vùng Độc`)
      for (const gz of this.groundZones) {
        const pts = [];
        const segs = 20;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push({ x: gz.x + Math.cos(a) * gz.radius, z: gz.z + Math.sin(a) * gz.radius });
        }
        this.renderGroundPolygon3D(ctx, pts, "rgba(163, 230, 53, 0.34)", "#a3e635", 2);
      }

      // 2. Draw Active Traps (`Bẫy Bào Tử`)
      for (const tr of this.traps) {
        const armed = tr.armTimer <= 0;
        const pts = [];
        const segs = 16;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push({ x: tr.x + Math.cos(a) * tr.radius, z: tr.z + Math.sin(a) * tr.radius });
        }
        this.renderGroundPolygon3D(
          ctx,
          pts,
          armed ? "rgba(168, 85, 247, 0.32)" : "rgba(148, 163, 184, 0.2)",
          armed ? "#a3e635" : "#94a3b8",
          2
        );
      }

      // 3. Draw Landing Target Ring for in-flight Parabolic Boulders (`Quăng Đá`)
      for (const ap of this.arcProjectiles) {
        const pts = [];
        const segs = 18;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push({ x: ap.endX + Math.cos(a) * ap.explosionRadius, z: ap.endZ + Math.sin(a) * ap.explosionRadius });
        }
        this.renderGroundPolygon3D(ctx, pts, "rgba(245, 158, 11, 0.28)", "#fbbf24", 2.5);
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

        if (sk.shape === "cone") {
          const pts = [{ x: tg.x, z: tg.z }];
          const halfRad = ((sk.angleDeg * 0.5) * Math.PI) / 180;
          const steps = 14;
          for (let i = 0; i <= steps; i++) {
            const a = tg.yaw - halfRad + (i / steps) * (halfRad * 2);
            pts.push({
              x: tg.x + Math.sin(a) * tg.effRange,
              z: tg.z + Math.cos(a) * tg.effRange,
            });
          }
          this.renderGroundPolygon3D(ctx, pts, fillCol, strokeCol, 2.2);
        } else if (sk.shape === "circle" || sk.shape === "trap") {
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
        } else if (sk.shape === "arc_projectile" && tg.targetLanding) {
          const r = sk.explosionRadius || 3.0;
          const pts = [];
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            pts.push({
              x: tg.targetLanding.x + Math.cos(a) * r,
              z: tg.targetLanding.z + Math.sin(a) * r,
            });
          }
          this.renderGroundPolygon3D(ctx, pts, "rgba(245, 158, 11, 0.32)", "#fde047", 2.4);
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

      // 2b. Ground Telegraphs, Toxic Zones & Traps overlaid directly on 3D terrain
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
          const r = Math.max(7, item.proj.scale * 0.9);
          ctx.fillStyle = "#b45309";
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

      // Overhead Name, State Icon (Alert / Panting / Flee / Recover / Poison Stacks), and F3 Debug Overlay
      const headY = bodyProj.sy - 115 * spriteScale;
      ctx.save();
      ctx.textAlign = "center";

      // State badge icon above head (Step 5 requirement)
      let stateBadge = "";
      if (c.stunTimer > 0) stateBadge = "💫 CHOÁNG";
      else if (c.rootTimer > 0) stateBadge = "🕸️ TRÓI";
      else if (c.aiState === "alert") stateBadge = "❗ GẦM CẢNH BÁO";
      else if (c.aiState === "panting") stateBadge = "💦 THỞ DỐC (3s)";
      else if (c.aiState === "flee") stateBadge = "🏳️ BỎ CHẠY";
      else if (c.aiState === "recover") stateBadge = "💤 HỒI PHỤC";
      else if (c.aiState === "chase") stateBadge = "⚔️ TRUY ĐUỔI";

      if (c.poisonStacks && c.poisonStacks.length > 0) {
        stateBadge += ` ☣️×${c.poisonStacks.length}`;
      }

      if (stateBadge) {
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.fillStyle = c.aiState === "alert" || c.aiState === "chase" ? "#fda4af" : "#7dd3fc";
        ctx.fillText(stateBadge, bodyProj.sx, headY - 22);
      }

      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillStyle = c.diet === "herbivore" ? "#86efac" : c.diet === "apex" ? "#fda4af" : "#fde047";
      ctx.fillText(c.isBoss ? `👑 ${c.name}` : c.isKin ? `🪺 ${c.name}` : c.name, bodyProj.sx, headY - 9);

      const bw = 48;
      const bh = 5;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(bodyProj.sx - bw / 2, headY - 5, bw, bh);
      ctx.fillStyle = c.poisonStacks?.length > 0 ? "#a3e635" : "#f43f5e";
      ctx.fillRect(bodyProj.sx - bw / 2, headY - 5, bw * Math.max(0, c.hp / c.maxHp), bh);

      // Step 2: F3 Debug Layer (State, Patience, Chase Stamina)
      if (this.debugF3) {
        ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
        ctx.fillRect(bodyProj.sx - 75, headY - 54, 150, 26);
        ctx.font = "10px monospace";
        ctx.fillStyle = "#38bdf8";
        ctx.fillText(
          `[${c.aiState}] Pat:${c.patience.toFixed(1)}s`,
          bodyProj.sx,
          headY - 42
        );
        ctx.fillStyle = "#fde047";
        ctx.fillText(
          `Stam:${Math.round(c.chaseStamina)}/${c.chaseStaminaMax}`,
          bodyProj.sx,
          headY - 31
        );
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
        speciesId: 'proto',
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

      // Player overhead status badges if poisoned/slowed/rooted/stunned
      const badges = [];
      if (this.player.poisonStacks.length > 0) badges.push(`☣️Độc×${this.player.poisonStacks.length}`);
      if (this.player.slowTimer > 0) badges.push(`❄️Chậm ${this.player.slowPct}%`);
      if (this.player.rootTimer > 0) badges.push(`🕸️Trói`);
      if (this.player.stunTimer > 0) badges.push(`💫Choáng`);
      if (badges.length > 0) {
        ctx.save();
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#fda4af";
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
      ctx.fillStyle = ready ? "rgba(45, 212, 191, 0.38)" : "rgba(148, 163, 184, 0.22)";
      ctx.strokeStyle = ready ? "#2dd4bf" : "#94a3b8";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(proj.sx, proj.sy, r * 1.45, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (proj.zCam < 70) {
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = ready ? "#5eead4" : "#cbd5e1";
        ctx.fillText(n.isHome ? (ready ? '🪺 Tổ dòng lai (sẵn sàng)' : '🪺 Nhà dòng lai của bạn') : `🪺 Tổ ${n.owner || 'loài khác'} (có thủ lĩnh)`, proj.sx, proj.sy - r * 0.9);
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
      const panel = document.getElementById('missionPanel');
      if (!panel || !this.missions) return;
      const now = Date.now();
      const till = Math.max(0, Math.ceil((this.missions.nextRefreshAt - now) / 1000));
      panel.replaceChildren();
      const title = document.createElement('strong');
      title.textContent = `Nhiệm vụ gen • đổi sau ${Math.floor(till / 60)}:${String(till % 60).padStart(2, '0')}`;
      panel.appendChild(title);
      for (const q of this.missions.board) {
        const line = document.createElement('div');
        line.className = 'mission-line' + (q.done ? ' done' : '');
        const seconds = Math.max(0, Math.ceil((q.expiresAt - now) / 1000));
        line.textContent = `${q.rarity.toUpperCase()} • ${q.name} ${q.done ? '✓' : `${q.progress}/${q.targetCount}`} • ${Math.ceil(seconds / 60)} phút • +${q.gp} gen`;
        panel.appendChild(line);
      }
    }

    updateHUDRealtime() {
      document.getElementById("btnFlight").textContent = this.player.isFlying ? "Hạ cánh [F]" : "Bay [F] (cần gen cánh)";
      const b = this.world.getBiomeData(this.player.x, this.player.z).dominant;
      const w = this.world.getCurrentWeather();
      const sp = this.evo.getCurrentSpecies();

      document.getElementById("hudHpText").textContent = `${Math.max(0, Math.round(this.player.hp))}/${this.player.maxHp}`;
      document.getElementById("hudHpFill").style.width = `${Math.max(0, Math.min(100, (this.player.hp / this.player.maxHp) * 100))}%`;

      document.getElementById("hudHungerText").textContent = `${Math.round(this.player.hunger)}%`;
      document.getElementById("hudHungerFill").style.width = `${Math.max(0, Math.min(100, this.player.hunger))}%`;

      document.getElementById("hudStaminaText").textContent = `${Math.round(this.player.stamina)}/${this.player.maxStamina}`;
      document.getElementById("hudStaminaFill").style.width = `${Math.max(0, Math.min(100, (this.player.stamina / this.player.maxStamina) * 100))}%`;

      document.getElementById("hudBiomeLine").textContent = `Vùng: ${b.name}`;
      document.getElementById("hudWeatherLine").textContent = `${w.name}`;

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

      // Reproduction button status (clearly displays which conditions are missing!)
      const rep = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);
      const btnRep = document.getElementById("btnReproduce");
      btnRep.disabled = !rep.canReproduce;
      btnRep.textContent = rep.canReproduce
        ? "🪺 Sinh sản tại tổ nhà (sẵn sàng)"
        : `🪺 Sinh Sản (${rep.missingText})`;
    }

    updateAllUI() {
      const m = this.evo.getGrowthMetrics();
      const passives = this.evo.getPassiveBonuses();
      const sp = this.evo.getCurrentSpecies();

      document.getElementById("hudGenBadge").textContent = `Thế hệ #${this.evo.generation} • ${sp.icon} ${sp.name} • Sinh sản ${this.evo.reproductionCount}`;
      document.getElementById("hudStageBadge").textContent = `Cấp ${m.stage} (${m.bodyScale}x)`;

      const regEl = document.getElementById("hudRegressionPill");
      if (this.evo.lastTransitionType === "death") {
        regEl.style.display = "inline-block";
        regEl.style.background = "rgba(244, 63, 94, 0.22)";
        regEl.style.color = "#fda4af";
        regEl.textContent = `Chết: -20% EP (-${this.evo.lastRegressionLostEP} EP) & mất mẫu chưa giải mã | Giữ Đột Biến`;
      } else if (this.evo.lastTransitionType === "reproduce") {
        regEl.style.display = "inline-block";
        regEl.style.background = "rgba(16, 185, 129, 0.22)";
        regEl.style.color = "#6ee7b7";
        regEl.textContent = `Sinh sản: EP về 0; +${m.reproductionBonusPct}% HP/ATK; giữ gen và bộ phận`;
      } else {
        regEl.style.display = "none";
      }

      document.getElementById("hudEvoText").textContent = `Đời này: ${this.evo.currentLifeEP}/200 EP (Tổng: ${m.totalEP} EP)`;
      document.getElementById("hudEvoFill").style.width = `${Math.min(100, (this.evo.currentLifeEP / 200) * 100)}%`;

      document.getElementById("hudGeneText").textContent = `Điểm gen: ${this.evo.genePoints} • Bộ phận: ${this.evo.unlockedParts.length}`;
      document.getElementById("hudGeneFill").style.width = `${Math.min(100, (this.evo.genePoints / 12) * 100)}%`;

      document.getElementById("hudSeedLine").textContent = `Seed: ${this.evo.currentSeed}`;

      // Passive Mutations strip on HUD
      const pStrip = document.getElementById("hudPassiveStrip");
      pStrip.innerHTML = "";
      if (passives.activePassives.length === 0) {
        const span = document.createElement("span");
        span.style.fontSize = "10px";
        span.style.color = "#94a3b8";
        span.textContent = "Chưa nâng gen. Săn loài khác, hoàn thành nhiệm vụ rồi mở nhánh trong Hồ sơ.";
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
          nameEl.textContent = `Chưa tiến hoá`;
          btn.title = "Săn loài khác, hoàn thành nhiệm vụ và gắn kỹ năng tại Hồ sơ.";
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
      const passives = this.evo.getPassiveBonuses();
      box.innerHTML = `
        <div style="background:rgba(7,17,24,0.75); border:1px solid rgba(45,212,191,0.3); border-radius:10px; padding:10px;">
          <div><strong>Thế hệ:</strong> #${this.evo.generation} • <strong>Loài:</strong> ${sp.icon} ${sp.name}</div>
          <div><strong>Seed hiện tại:</strong> <code>${this.evo.currentSeed}</code></div>
          <div><strong>Tiến trình Tiến Hoá:</strong> ${this.evo.currentLifeEP}/200 EP đời này (Tổng: ${m.totalEP} EP)</div>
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
      if (!this.evo.equippedSkills.includes('hybrid_flight') || !this.evo.equippedParts.Wings) {
        this.pushToast('Cần trang bị cánh và gắn kỹ năng Bay vào một trong ba ô.');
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
      const rep = this.evo.evaluateReproductionState(this.player, this.world.nests, this.simTime);

      if (this.activeModalTab === 'overview') {
        const skillOptions = this.evo.getAvailableSkillIds();
        body.innerHTML = `<div class="grid-2col">
          <div class="info-box"><h4>Cá thể lai đời ${this.evo.generation}</h4>
            <div class="stat-grid">
              <div class="stat-item"><span>EP đời này:</span><span class="stat-val">${this.evo.currentLifeEP}/${B.REPRODUCTION.minLifeEP}</span></div>
              <div class="stat-item"><span>HP / ATK:</span><span class="stat-val">${m.maxHp} / ${m.baseAtk}</span></div>
              <div class="stat-item"><span>Kích thước:</span><span class="stat-val">${m.bodyScale}x</span></div>
              <div class="stat-item"><span>Đã sinh sản:</span><span class="stat-val">${this.evo.reproductionCount} lần (+${m.reproductionBonusPct}% HP/ATK)</span></div>
              <div class="stat-item"><span>Điểm gen:</span><span class="stat-val">${this.evo.genePoints}</span></div>
              <div class="stat-item"><span>Tổ nhà:</span><span class="stat-val">${rep.nestOk ? 'Đã ở gần' : 'Cách ' + rep.minNestDist.toFixed(0) + 'm'}</span></div>
            </div>
            <p>${this.evo.lastTransitionReason}</p>
            <h4>Kỹ năng bị động tự hoạt động</h4>
            <p>${passives.activePassives.map(p => p.icon + ' ' + p.name).join(' • ') || 'Chưa nâng nhánh gen nào'}</p>
          </div>
          <div class="info-box"><h4>4 ô hành động: 1 đánh thường + 3 kỹ năng chủ động</h4>
            <label>Hiệu ứng đánh thường
              <select id="selectBasicEffect" class="hybrid-select">
                <option value="none">Vuốt thường</option>
                ${this.evo.unlockedParts.includes('scorpion_head') ? '<option value="poison">Vuốt gây độc</option>' : ''}
              </select>
            </label>
            ${[0,1,2].map(i => `<label>Ô chủ động ${i+2}
              <select class="hybrid-select" data-active-slot="${i}">
                <option value="">Để trống</option>
                ${skillOptions.map(id => `<option value="${id}" ${this.evo.equippedSkills[i] === id ? 'selected' : ''}>${B.SKILLS[id].icon} ${B.SKILLS[id].name}</option>`).join('')}
              </select></label>`).join('')}
            <p>Muốn lưu thành loài mới khi sinh sản, gắn ít nhất 2 kỹ năng chủ động.</p>
          </div>
        </div>`;
        const basicSelect = body.querySelector('#selectBasicEffect');
        basicSelect.value = this.evo.basicEffect;
        basicSelect.addEventListener('change', () => { this.evo.basicEffect = basicSelect.value; this.evo.saveToStorage(); this.updateAllUI(); });
        body.querySelectorAll('[data-active-slot]').forEach(sel => sel.addEventListener('change', () => {
          this.evo.equipSkill(Number(sel.dataset.activeSlot), sel.value || null);
          this.updateAllUI(); this.renderModalContent();
        }));
      } else if (this.activeModalTab === 'genes') {
        const parts = window.HYBRID_PARTS;
        body.innerHTML = `<div class="grid-2col">
          <div class="info-box"><h4>Săn loài khác để mở bộ phận</h4>
            <p>Mỗi bộ phận được mở bằng nhiệm vụ săn. Gắn bộ phận để thay hình dạng; kỹ năng từ bộ phận có thể gán vào ba ô.</p>
            ${Object.entries(parts).map(([id, part]) => `<div class="hybrid-row">
              <strong>${part.icon} ${part.name}</strong><span>Nguồn: ${part.source}</span>
              <span>${part.skills.map(sk => B.SKILLS[sk]?.name || sk).join(', ')}</span>
              ${this.evo.unlockedParts.includes(id) ? `<button class="ui-btn" data-equip-part="${id}" ${this.evo.equippedParts[part.group] === id ? 'disabled' : ''}>${this.evo.equippedParts[part.group] === id ? 'Đang gắn' : 'Gắn bộ phận'}</button>` : '<span>Chưa mở: hoàn thành nhiệm vụ tương ứng</span>'}
            </div>`).join('')}
          </div>
          <div class="info-box"><h4>Nâng nhánh gen bằng điểm gen</h4>
            <p>Điểm gen và nhánh đã nâng được giữ sau khi chết hoặc sinh sản.</p>
            ${Object.entries(window.MUTATION_CATALOG).map(([id, gene]) => {
              const level = this.evo.getMutationLevel(id), cost = 2 + level * 2;
              return `<div class="hybrid-row"><strong>${gene.icon} ${gene.name}: ${level}/${gene.maxLevel}</strong>
                <span>${gene.desc(Math.min(gene.maxLevel, level + 1))}</span>
                <button class="ui-btn btn-gene" data-upgrade-gene="${id}" ${level >= gene.maxLevel ? 'disabled' : ''}>Nâng cấp (${cost} điểm gen)</button></div>`;
            }).join('')}
            <h4>Giống lai đã tạo (${this.evo.savedSpecies.length}/3)</h4>
            <p>${this.evo.savedSpecies.map(s => s.name + ' (' + s.skills.length + ' skill)').join(' • ') || 'Chưa có. Cần 2 kỹ năng chủ động trước khi sinh sản.'}</p>
          </div>
        </div>`;
        body.querySelectorAll('[data-equip-part]').forEach(btn => btn.addEventListener('click', () => {
          if (this.evo.equipPart(btn.dataset.equipPart)) { this.updateAllUI(); this.renderModalContent(); }
        }));
        body.querySelectorAll('[data-upgrade-gene]').forEach(btn => btn.addEventListener('click', () => {
          if (!this.evo.upgradeGene(btn.dataset.upgradeGene)) this.pushToast('Cần mở bộ phận nguồn và đủ điểm gen; hoặc đã đạt cấp tối đa.');
          else { this.syncPlayerStatsWithGrowth(); this.updateAllUI(); this.renderModalContent(); }
        }));
      } else if (this.activeModalTab === "studio") {
        body.innerHTML = `
          <div class="grid-2col">
            <div class="info-box">
              <h4>Xuất / Nhập JSON Nhân Vật (Chuẩn Bone Animator Studio v20/v23)</h4>
              <p style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                Mỗi loài (<code>proto</code>, <code>venom</code>, <code>armor</code>) có gói bộ xương và animation riêng nạp từ <code>window.SPECIES_PACKAGES[id]</code> kèm điểm bắn <code>muzzle</code> trong <code>species_&lt;id&gt;_meta.json</code>.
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
                • Nhấn phím <strong>F3</strong> để bật/tắt lớp Debug AI (hiển thị State, Kiên nhẫn, Thể lực đuổi trên đầu quái).<br/>
                • Trang kiểm thử hình học vùng đánh: <code>tests/combat_shapes.html</code>.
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
          this.pushToast(`Đã xuất file JSON của loài [${sp.name}]!`, "#2dd4bf");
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
