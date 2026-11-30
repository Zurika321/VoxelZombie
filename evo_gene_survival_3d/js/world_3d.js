/**
 * Deterministic Seeded 3D Smooth Mesh Terrain, Water System & Living Ecosystem Engine
 * - Fixed bounded map (`WORLD_RADIUS = 135`) that never expands by level or generation.
 * - Each generation uses a new seed; identical seeds produce 100% identical terrain, water basins, biomes, flora & initial fauna.
 * - Smooth continuous triangle mesh terrain + 3D water surface mesh (`WATER_LEVEL = 0.25`) with 3 ecological biomes:
 *   1. Thảo Nguyên Sinh Khí (`lush_meadow`) — Cỏ xanh, hoa dại, cây cổ thụ nhiều tán, đá rêu, suối nước trong.
 *   2. Đầm Lầy Độc Khuẩn (`toxic_marsh`) — Bùn tím, rêu phát quang, cây đước khô rễ chùm, nấm bào tử khổng lồ, lau sậy, hồ nước độc.
 *   3. Đỉnh Đá Gió Lốc (`windswept_crags`) — Nền đá phiến nứt, tảng đá góc cạnh, cụm tinh thể ngọc, thông núi gió lốc, hồ nước khoáng.
 * - Computes exact terrain height, water depth, slope normal, 3D perspective projection (`forwardDepth: rz`),
 *   frustum/distance culling, and 4-direction sprite selection relative to camera yaw.
 */
(function () {
  function hashSeedString(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "EVO-SEED-001");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createPRNG(seedStr) {
    let a = hashSeedString(seedStr) || 123456789;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const BIOMES = {
    lush_meadow: {
      id: "lush_meadow",
      name: "Thảo Nguyên Sinh Khí",
      desc: "Thung lũng cỏ xanh, hoa dại, cây cổ thụ, đá phủ rêu và suối nước ngọt mát lành.",
      baseColor: [38, 134, 92],
      ridgeColor: [72, 174, 118],
      shoreColor: [194, 178, 128],
      waterFill: "rgba(14, 165, 233, 0.56)",
      waterStroke: "rgba(125, 211, 252, 0.36)",
      poisonHazard: 0,
      windLift: 1.0,
    },
    toxic_marsh: {
      id: "toxic_marsh",
      name: "Đầm Lầy Độc Khuẩn",
      desc: "Vùng trũng bùn tím, hồ nước axit lục-tím, nấm bào tử phát quang, cây đước mục và đá ăn mòn.",
      baseColor: [76, 50, 112],
      ridgeColor: [108, 138, 60],
      shoreColor: [64, 82, 58],
      waterFill: "rgba(132, 204, 22, 0.48)",
      waterStroke: "rgba(192, 132, 252, 0.38)",
      poisonHazard: 2.2,
      windLift: 0.9,
    },
    windswept_crags: {
      id: "windswept_crags",
      name: "Đỉnh Đá Gió Lốc",
      desc: "Sườn núi đá phiến dốc đứng, tảng đá góc cạnh, cụm tinh thể ngọc, thông núi và hồ nước khoáng.",
      baseColor: [122, 98, 76],
      ridgeColor: [184, 148, 98],
      shoreColor: [100, 116, 139],
      waterFill: "rgba(56, 189, 248, 0.52)",
      waterStroke: "rgba(186, 230, 253, 0.32)",
      poisonHazard: 0,
      windLift: 1.35,
    },
  };

  const WEATHER_EVENTS = [
    {
      id: "lush_bloom",
      name: "Mùa Sinh Sôi (Nở Hoa)",
      desc: "Tốc độ mọc thức ăn +40%, hồi thể lực nhanh hơn 20%.",
      staminaMult: 1.2,
      poisonMult: 0.85,
      flightLiftMult: 1.0,
      skyTop: "#0a2230",
      skyHorizon: "#164e63",
      fogColor: [18, 55, 68],
    },
    {
      id: "toxic_rain",
      name: "Mưa Bào Tử Độc",
      desc: "Mưa độc bao phủ bản đồ: tăng 35% hiệu lực kỹ năng Độc và xuất hiện nhiều mẫu Gen Độc.",
      staminaMult: 0.95,
      poisonMult: 1.35,
      flightLiftMult: 0.9,
      skyTop: "#1a102e",
      skyHorizon: "#3b1d5e",
      fogColor: [42, 24, 68],
    },
    {
      id: "thermal_gale",
      name: "Gió Lốc Nhiệt Đới",
      desc: "Luồng khí nóng bốc cao: giảm 30% tiêu hao thể lực khi Bay và tăng tốc độ di chuyển 15%.",
      staminaMult: 1.1,
      poisonMult: 1.0,
      flightLiftMult: 1.35,
      skyTop: "#1e1b18",
      skyHorizon: "#574128",
      fogColor: [64, 48, 32],
    },
    {
      id: "apex_migration",
      name: "Đợt Di Cư Săn Mồi",
      desc: "Các loài thú săn mồi di chuyển tích cực; săn mồi thưởng +30% Điểm Tiến Hoá.",
      staminaMult: 1.0,
      poisonMult: 1.1,
      flightLiftMult: 1.05,
      skyTop: "#1f121d",
      skyHorizon: "#4c1d3d",
      fogColor: [52, 24, 44],
    },
  ];

  class World3DEngine {
    constructor(seedStr) {
      this.WORLD_RADIUS = 135; // Fixed bounded map radius
      this.MESH_STEP = 6; // Smooth triangle mesh vertex spacing
      this.WATER_LEVEL = -0.35; // Global water surface elevation
      this.initWithSeed(seedStr);
    }

    initWithSeed(seedStr) {
      this.seedStr = String(seedStr || "EVO-GEN-001");
      this.seedHash = hashSeedString(this.seedStr);
      this.rng = createPRNG(this.seedStr);

      // Deterministic noise phase offsets from seed
      this.ox1 = (this.rng() - 0.5) * 500;
      this.oz1 = (this.rng() - 0.5) * 500;
      this.ox2 = (this.rng() - 0.5) * 500;
      this.oz2 = (this.rng() - 0.5) * 500;
      this.biomeAngleOffset = this.rng() * Math.PI * 2;

      // Weather state
      this.weatherTimer = 0;
      this.weatherDuration = 55;
      this.weatherIndex = Math.floor(this.rng() * WEATHER_EVENTS.length);

      this.buildSmoothTerrainMesh();
      this.spawnEcosystemNodes();
    }

    getCurrentWeather() {
      return WEATHER_EVENTS[this.weatherIndex] || WEATHER_EVENTS[0];
    }

    sampleNoise(x, z) {
      const nx = x + this.ox1;
      const nz = z + this.oz1;
      const mx = x + this.ox2;
      const mz = z + this.oz2;

      const n1 = Math.sin(nx * 0.032) * Math.cos(nz * 0.032);
      const n2 = Math.sin((nx + nz) * 0.055) * 0.55;
      const n3 = Math.cos(mx * 0.095 - mz * 0.085) * 0.25;
      return n1 + n2 + n3;
    }

    getBiomeData(x, z) {
      const angle = Math.atan2(z, x) + this.biomeAngleOffset;
      const warp = this.sampleNoise(x * 0.6, z * 0.6) * 0.55;
      const a = angle + warp;

      const c1 = Math.max(0, Math.cos(a));
      const c2 = Math.max(0, Math.cos(a - (Math.PI * 2) / 3));
      const c3 = Math.max(0, Math.cos(a - (Math.PI * 4) / 3));
      const sum = c1 + c2 + c3 + 0.0001;

      const distCenter = Math.hypot(x, z);
      const centerBlend = Math.max(0, 1 - distCenter / 22);
      const wLush = (c1 / sum) * (1 - centerBlend) + centerBlend;
      const wMarsh = (c2 / sum) * (1 - centerBlend);
      const wCrags = (c3 / sum) * (1 - centerBlend);

      let dominant = BIOMES.lush_meadow;
      if (wMarsh >= wLush && wMarsh >= wCrags) dominant = BIOMES.toxic_marsh;
      else if (wCrags >= wLush && wCrags >= wMarsh) dominant = BIOMES.windswept_crags;

      return {
        dominant,
        weights: {
          lush_meadow: wLush,
          toxic_marsh: wMarsh,
          windswept_crags: wCrags,
        },
      };
    }

    /**
     * Smooth continuous 3D terrain elevation at any world `(x, z)`
     * Incorporates natural river channels in Lush Meadow, lagoons in Toxic Marsh, and mineral tarns in Crags.
     */
    getTerrainHeight(x, z) {
      const b = this.getBiomeData(x, z);
      const baseWave = this.sampleNoise(x, z);
      const ridgeWave = Math.abs(Math.sin((x - this.ox2) * 0.048) * Math.cos((z + this.oz2) * 0.048));

      // Natural meandering river / lagoon basin curve across the world
      const riverCurve = Math.abs(Math.sin((x + this.ox1 * 0.3) * 0.024 + Math.cos((z + this.oz1 * 0.3) * 0.024) * 1.4));
      const riverCarve = riverCurve < 0.24 ? (1 - riverCurve / 0.24) * 2.2 : 0;

      // Lush meadow: rolling hills (0.2 .. 4.5m) carved by freshwater stream/ponds
      const hLush = 1.45 + baseWave * 1.85 - riverCarve * 1.15;
      // Toxic marsh: low basin wetlands (-1.8 .. 1.4m) with broad toxic pools
      const hMarsh = -0.65 + baseWave * 1.05 - riverCarve * 0.7;
      // Windswept crags: elevated steep slopes & peaks (2.8 .. 13.5m) with occasional deep tarn basin
      const hCrags = 3.8 + baseWave * 3.4 + ridgeWave * 5.6 - riverCarve * 1.4;

      let h =
        hLush * b.weights.lush_meadow +
        hMarsh * b.weights.toxic_marsh +
        hCrags * b.weights.windswept_crags;

      // Keep spawn center (0,0) slightly above water so newborn starts on solid ground near a shore
      const distFromOrigin = Math.hypot(x, z);
      if (distFromOrigin < 12 && h < this.WATER_LEVEL + 0.35) {
        const lift = (1 - distFromOrigin / 12) * (this.WATER_LEVEL + 0.55 - h);
        h += Math.max(0, lift);
      }

      // Natural rim rise near fixed world boundary
      if (distFromOrigin > this.WORLD_RADIUS - 18) {
        const t = Math.min(1, (distFromOrigin - (this.WORLD_RADIUS - 18)) / 18);
        h += t * t * 6.5;
      }
      return h;
    }

    isWaterAt(x, z) {
      return this.getTerrainHeight(x, z) < this.WATER_LEVEL;
    }

    getWaterDepth(x, z) {
      return Math.max(0, this.WATER_LEVEL - this.getTerrainHeight(x, z));
    }

    getTerrainNormal(x, z) {
      const eps = 0.75;
      const hL = this.getTerrainHeight(x - eps, z);
      const hR = this.getTerrainHeight(x + eps, z);
      const hD = this.getTerrainHeight(x, z - eps);
      const hU = this.getTerrainHeight(x, z + eps);
      const dx = (hR - hL) / (2 * eps);
      const dz = (hU - hD) / (2 * eps);
      const len = Math.hypot(dx, 1, dz) || 1;
      return {
        nx: -dx / len,
        ny: 1 / len,
        nz: -dz / len,
        slopeGradX: dx,
        slopeGradZ: dz,
      };
    }

    buildSmoothTerrainMesh() {
      this.triangles = [];
      this.waterTriangles = [];
      this.groundDecals = [];
      const R = this.WORLD_RADIUS;
      const step = this.MESH_STEP;
      const wl = this.WATER_LEVEL;

      for (let gz = -R; gz < R; gz += step) {
        for (let gx = -R; gx < R; gx += step) {
          const cx = gx + step * 0.5;
          const cz = gz + step * 0.5;
          if (Math.hypot(cx, cz) > R + step) continue;

          const x0 = gx, z0 = gz;
          const x1 = gx + step, z1 = gz + step;

          const y00 = this.getTerrainHeight(x0, z0);
          const y10 = this.getTerrainHeight(x1, z0);
          const y01 = this.getTerrainHeight(x0, z1);
          const y11 = this.getTerrainHeight(x1, z1);
          const avgY = (y00 + y10 + y01 + y11) * 0.25;

          const b = this.getBiomeData(cx, cz);
          const domId = b.dominant.id;
          const n = this.getTerrainNormal(cx, cz);

          const wL = b.weights.lush_meadow;
          const wM = b.weights.toxic_marsh;
          const wC = b.weights.windswept_crags;

          const elevFactor = Math.max(0, Math.min(1, (y00 + 2) / 14));
          const cLush = BIOMES.lush_meadow.baseColor;
          const cMarsh = BIOMES.toxic_marsh.baseColor;
          const cCrag = BIOMES.windswept_crags.baseColor;

          // Subtle deterministic variation per cell for natural grass/soil/rock texture
          const cellNoise = Math.sin(gx * 0.37 + gz * 0.53 + this.seedHash * 0.001);
          const sunDot = Math.max(0.42, Math.min(1.18, n.nx * 0.38 + n.ny * 0.82 - n.nz * 0.25));

          let r = (cLush[0] * wL + cMarsh[0] * wM + cCrag[0] * wC + elevFactor * 24 + cellNoise * 9) * sunDot;
          let g = (cLush[1] * wL + cMarsh[1] * wM + cCrag[1] * wC + elevFactor * 18 + cellNoise * 11) * sunDot;
          let bl = (cLush[2] * wL + cMarsh[2] * wM + cCrag[2] * wC + elevFactor * 12 + cellNoise * 7) * sunDot;

          // Shoreline / underwater bed tinting near water level
          if (avgY < wl + 0.45) {
            const shoreCol = b.dominant.shoreColor;
            const tShore = Math.max(0, Math.min(0.68, (wl + 0.45 - avgY) / 1.4));
            r = r * (1 - tShore) + shoreCol[0] * sunDot * tShore;
            g = g * (1 - tShore) + shoreCol[1] * sunDot * tShore;
            bl = bl * (1 - tShore) + shoreCol[2] * sunDot * tShore;
          }

          const ri = Math.max(0, Math.min(255, Math.round(r)));
          const gi = Math.max(0, Math.min(255, Math.round(g)));
          const bi = Math.max(0, Math.min(255, Math.round(bl)));

          const fillCol = `rgb(${ri},${gi},${bi})`;
          const strokeCol = `rgba(${Math.min(255, ri + 16)},${Math.min(255, gi + 20)},${Math.min(255, bi + 16)},0.24)`;

          this.triangles.push({
            cx: gx + step * 0.33,
            cy: (y00 + y10 + y01) / 3,
            cz: gz + step * 0.33,
            v0: { x: x0, y: y00, z: z0 },
            v1: { x: x1, y: y10, z: z0 },
            v2: { x: x0, y: y01, z: z1 },
            fillCol,
            strokeCol,
            biomeId: domId,
          });
          this.triangles.push({
            cx: gx + step * 0.67,
            cy: (y10 + y11 + y01) / 3,
            cz: gz + step * 0.67,
            v0: { x: x1, y: y10, z: z0 },
            v1: { x: x1, y: y11, z: z1 },
            v2: { x: x0, y: y01, z: z1 },
            fillCol,
            strokeCol,
            biomeId: domId,
          });

          // If any corner of this cell is below WATER_LEVEL, add translucent 3D water surface triangles
          if (y00 < wl || y10 < wl || y01 < wl || y11 < wl) {
            this.waterTriangles.push({
              cx: gx + step * 0.33,
              cy: wl,
              cz: gz + step * 0.33,
              v0: { x: x0, y: wl, z: z0 },
              v1: { x: x1, y: wl, z: z0 },
              v2: { x: x0, y: wl, z: z1 },
              fillCol: b.dominant.waterFill,
              strokeCol: b.dominant.waterStroke,
              biomeId: domId,
              phase: (gx * 0.19 + gz * 0.23) % 6.28,
            });
            this.waterTriangles.push({
              cx: gx + step * 0.67,
              cy: wl,
              cz: gz + step * 0.67,
              v0: { x: x1, y: wl, z: z0 },
              v1: { x: x1, y: wl, z: z1 },
              v2: { x: x0, y: wl, z: z1 },
              fillCol: b.dominant.waterFill,
              strokeCol: b.dominant.waterStroke,
              biomeId: domId,
              phase: (gx * 0.23 + gz * 0.17) % 6.28,
            });
          } else if (((gx + gz) % 12 === 0) && Math.abs(cellNoise) > 0.42) {
            // Spawn biome-specific surface ground decals (grass blades, flowers, moss veins, rock slabs)
            let decalKind = "grass_blades";
            if (domId === "lush_meadow") {
              decalKind = cellNoise > 0.68 ? "wildflower_patch" : "grass_blades";
            } else if (domId === "toxic_marsh") {
              decalKind = cellNoise > 0.65 ? "toxic_vein" : "marsh_moss";
            } else {
              decalKind = cellNoise > 0.65 ? "crag_strata" : "pebble_slab";
            }
            this.groundDecals.push({
              x: cx + (cellNoise * 1.5),
              y: this.getTerrainHeight(cx, cz),
              z: cz - (cellNoise * 1.2),
              biomeId: domId,
              decalKind,
              seedVal: Math.abs(cellNoise),
            });
          }
        }
      }
    }

    spawnEcosystemNodes() {
      this.foods = [];
      this.nests = [];
      this.landmarks = [];

      // 1. Spawn 65 natural food & gene sample nodes across the 3 biomes
      for (let i = 0; i < 65; i++) {
        const angle = this.rng() * Math.PI * 2;
        const rad = 10 + Math.sqrt(this.rng()) * (this.WORLD_RADIUS - 22);
        const x = Math.cos(angle) * rad;
        const z = Math.sin(angle) * rad;
        const y = Math.max(this.WATER_LEVEL + 0.1, this.getTerrainHeight(x, z));
        const b = this.getBiomeData(x, z).dominant;

        let type = "berry_nectar";
        let name = "Quả Sinh Khí";
        let epReward = 26;
        let hungerRestore = 28;
        let geneKey = "gene_biolum";
        let color = "#34d399";

        if (b.id === "toxic_marsh") {
          if (this.rng() < 0.62) {
            type = "toxic_gland";
            name = "Bào Tử Tuyến Độc";
            epReward = 30;
            hungerRestore = 20;
            geneKey = "gene_poison";
            color = "#a3e635";
          } else {
            type = "chitin_fungus";
            name = "Nấm Vỏ Giáp";
            epReward = 28;
            hungerRestore = 24;
            geneKey = "gene_carapace";
            color = "#f59e0b";
          }
        } else if (b.id === "windswept_crags") {
          if (this.rng() < 0.58) {
            type = "aero_membrane";
            name = "Tinh Thể Lông Vũ";
            epReward = 34;
            hungerRestore = 22;
            geneKey = "gene_flight";
            color = "#38bdf8";
          } else {
            type = "horn_mineral";
            name = "Khoáng Thạch Sừng";
            epReward = 32;
            hungerRestore = 20;
            geneKey = "gene_predator";
            color = "#fb7185";
          }
        } else {
          if (this.rng() < 0.35) {
            type = "chitin_fungus";
            name = "Nấm Vỏ Giáp";
            epReward = 28;
            hungerRestore = 25;
            geneKey = "gene_carapace";
            color = "#f59e0b";
          }
        }

        this.foods.push({
          id: `food_${i}`,
          x,
          y,
          z,
          type,
          name,
          epReward,
          hungerRestore,
          geneKey,
          color,
          biomeId: b.id,
          depletedUntil: 0,
          harvestCountInZone: 0,
        });
      }

      // 2. Spawn 4 Nesting Sites (Tổ Sinh Sản) on dry ground above WATER_LEVEL
      const nestAngles = [0.4, 2.0, 3.6, 5.1];
      for (let i = 0; i < nestAngles.length; i++) {
        let bestX = 20, bestZ = 20, bestY = 1.5;
        for (let attempt = 0; attempt < 16; attempt++) {
          const a = nestAngles[i] + (this.rng() - 0.5) * 0.6;
          const r = 20 + i * 20 + attempt * 1.5;
          const tx = Math.cos(a) * r;
          const tz = Math.sin(a) * r;
          const ty = this.getTerrainHeight(tx, tz);
          if (ty > this.WATER_LEVEL + 0.4) {
            bestX = tx;
            bestZ = tz;
            bestY = ty;
            break;
          }
        }
        this.nests.push({
          id: `nest_${i}`,
          name: "Tổ Sinh Sản Tiến Hoá",
          x: bestX,
          y: bestY,
          z: bestZ,
        });
      }

      // 3. Spawn 130 Diverse Biome-Specific Trees, Grass Clusters, Rocks, Mushrooms & Crystals
      const lushTypes = ["lush_tree", "grass_clump", "flower_bush", "meadow_rock", "grass_clump"];
      const marshTypes = ["swamp_tree", "spore_mushroom", "marsh_reeds", "marsh_rock", "marsh_reeds"];
      const cragTypes = ["crag_boulder", "crystal_spire", "crag_pine", "crag_slate", "crag_boulder"];

      for (let i = 0; i < 120; i++) {
        const angle = this.rng() * Math.PI * 2;
        const rad = 5 + Math.sqrt(this.rng()) * (this.WORLD_RADIUS - 12);
        const x = Math.cos(angle) * rad;
        const z = Math.sin(angle) * rad;
        const rawY = this.getTerrainHeight(x, z);
        const b = this.getBiomeData(x, z).dominant;
        const inWater = rawY < this.WATER_LEVEL;

        let propType = "grass_clump";
        if (b.id === "lush_meadow") {
          propType = inWater ? "water_lily" : lushTypes[Math.floor(this.rng() * lushTypes.length)];
        } else if (b.id === "toxic_marsh") {
          propType = inWater ? "marsh_reeds" : marshTypes[Math.floor(this.rng() * marshTypes.length)];
        } else {
          propType = inWater ? "crag_boulder" : cragTypes[Math.floor(this.rng() * cragTypes.length)];
        }

        const y = inWater ? this.WATER_LEVEL : rawY;
        this.landmarks.push({
          id: `prop_${i}`,
          x,
          y,
          z,
          biomeId: b.id,
          propType,
          scale: 0.78 + this.rng() * 0.72,
          variantSeed: this.rng(),
        });
      }
    }

    project3D(wx, wy, wz, camera, canvasW, canvasH) {
      const dx = wx - camera.x;
      const dy = wy - camera.y;
      const dz = wz - camera.z;

      const cosYaw = Math.cos(camera.yaw);
      const sinYaw = Math.sin(camera.yaw);

      const rx = dx * cosYaw - dz * sinYaw;
      const rz = dx * sinYaw + dz * cosYaw;

      const cosPitch = Math.cos(camera.pitch);
      const sinPitch = Math.sin(camera.pitch);
      const ry = dy * cosPitch + rz * sinPitch;
      const zCam = rz * cosPitch - dy * sinPitch;

      if (zCam <= 1.2) {
        return { visible: false, zCam };
      }

      const fovScale = Math.min(canvasW, canvasH) * 0.88;
      const perspective = fovScale / zCam;
      const sx = canvasW * 0.5 + rx * perspective;
      const sy = canvasH * 0.52 - ry * perspective;

      const margin = 180;
      const visible =
        zCam <= camera.cullDistance &&
        sx >= -margin &&
        sx <= canvasW + margin &&
        sy >= -margin &&
        sy <= canvasH + margin;

      return {
        visible,
        forwardDepth: rz,
        sx,
        sy,
        zCam,
        scale: perspective,
      };
    }

    resolveSpriteDirection(facingYaw, cameraYaw) {
      let rel = facingYaw - cameraYaw;
      while (rel <= -Math.PI) rel += Math.PI * 2;
      while (rel > Math.PI) rel -= Math.PI * 2;

      const deg = (rel * 180) / Math.PI;
      if (deg >= -45 && deg <= 45) return "up";
      if (deg > 45 && deg < 135) return "right";
      if (deg < -45 && deg > -135) return "left";
      return "down";
    }
  }

  window.BIOMES = BIOMES;
  window.WEATHER_EVENTS = WEATHER_EVENTS;
  window.World3DEngine = World3DEngine;
  window.createSeededPRNG = createPRNG;
})();
