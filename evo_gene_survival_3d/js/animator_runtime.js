/**
 * Bone Animator Studio v20/v23 Multi-Species Runtime Engine
 * - Preloads all 3 species packages (`proto`, `venom`, `armor`) from `window.DEFAULT_CREATURE_STUDIO_PACKAGE`
 *   and `window.SPECIES_PACKAGES` so species switching on reproduction is instant and stutter-free.
 * - Falls back cleanly to `DEFAULT_CREATURE_STUDIO_PACKAGE` with species GroupBlock overrides if a species
 *   package is missing, and falls back to `"Attack"` if a custom skill animation (`Sweep`, `Dash`, `Throw`, `Stomp`)
 *   is missing in a custom imported rig.
 * - Provides `getMuzzleOffset(speciesId, dir, scale)` from `window.SPECIES_META`.
 */
(function () {
  const D = Math.PI / 180;
  const DIRS = ["down", "up", "left", "right"];

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function applyEase(t, mode) {
    t = Math.max(0, Math.min(1, t));
    if (mode === "step") return 0;
    if (mode === "easeIn") return t * t;
    if (mode === "easeOut") return 1 - (1 - t) * (1 - t);
    if (mode === "easeInOut") return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    return t;
  }

  const FALLBACK_SPECIES_VARIANTS = {
    proto: {
      Head: "Đầu Mầm Sinh",
      Body: "Thân Mầm Sinh",
      Wings: "Không Cánh",
      Weapon: "Vuốt Sơ Sinh",
    },
    venom: {
      Head: "Đầu Nanh Độc",
      Body: "Thân Độc Quang",
      Wings: "Không Cánh",
      Weapon: "Đuôi Bọ Cạp Độc",
    },
    armor: {
      Head: "Đầu Sừng Thiết Giáp",
      Body: "Thân Giáp Gai",
      Wings: "Không Cánh",
      Weapon: "Kiếm Sừng Tinh Thể",
    },
  };

  class SingleRigPackage {
    constructor(pkg) {
      const rawModel = pkg.model && typeof pkg.model === "object" ? pkg.model : pkg;
      this.format = pkg.format || "BoneAnimatorStudioWeb";
      this.version = pkg.version || 2;
      this.model = clone(rawModel);
      this.assets = clone(pkg.assets && typeof pkg.assets === "object" ? pkg.assets : {});
      this.images = {};

      if (!this.model.rigsByDir) this.model.rigsByDir = {};
      for (const d of DIRS) {
        if (!this.model.rigsByDir[d]) {
          this.model.rigsByDir[d] = {
            bones: clone(this.model.bones || []),
            blocks: clone(this.model.blocks || []),
          };
        }
      }
      this.model.groupBlocks = Array.isArray(this.model.groupBlocks) ? this.model.groupBlocks : [];
      this.model.animationSets = Array.isArray(this.model.animationSets) ? this.model.animationSets : [];

      for (const [name, src] of Object.entries(this.assets)) {
        const img = new Image();
        img.src = src;
        this.images[name] = img;
      }
    }
  }

  class BoneAnimatorRuntime {
    constructor(defaultPackageData) {
      this.packages = {};
      this.preloadAllSpecies(defaultPackageData);
    }

    preloadAllSpecies(defaultPackageData) {
      const basePkg = defaultPackageData || window.DEFAULT_CREATURE_STUDIO_PACKAGE;
      this.packages.proto = new SingleRigPackage(basePkg);

      const spMap = window.SPECIES_PACKAGES || {};
      for (const sid of ["venom", "armor"]) {
        if (spMap[sid]) {
          this.packages[sid] = new SingleRigPackage(spMap[sid]);
        } else {
          this.packages[sid] = null; // Will fallback to proto package + GroupBlock override
        }
      }

      // Expose current active package fields for Studio Import/Export modal compatibility
      this.activeSpeciesId = "proto";
      this.syncActiveHandles("proto");
    }

    syncActiveHandles(speciesId) {
      const pkg = this.getRigPackage(speciesId);
      this.model = pkg.model;
      this.assets = pkg.assets;
      this.images = pkg.images;
    }

    getRigPackage(speciesId) {
      if (speciesId && this.packages[speciesId]) {
        return this.packages[speciesId];
      }
      return this.packages.proto;
    }

    hasDedicatedPackage(speciesId) {
      return !!(speciesId && this.packages[speciesId]);
    }

    loadPackage(pkg, targetSpeciesId = null) {
      if (!pkg || typeof pkg !== "object") {
        throw new Error("Gói JSON nhân vật không hợp lệ.");
      }
      const sid = targetSpeciesId || this.activeSpeciesId || "proto";
      this.packages[sid] = new SingleRigPackage(pkg);
      this.syncActiveHandles(sid);
    }

    exportStudioPackage(variantOverrides, speciesId = null) {
      const pkg = this.getRigPackage(speciesId || this.activeSpeciesId);
      const out = {
        format: "BoneAnimatorStudioWeb",
        version: 2,
        model: clone(pkg.model),
        assets: clone(pkg.assets),
      };
      if (variantOverrides && typeof variantOverrides === "object") {
        for (const g of out.model.groupBlocks) {
          if (variantOverrides[g.name]) {
            g.defaultVariant = variantOverrides[g.name];
          }
        }
      }
      return out;
    }

    getMuzzleOffset(speciesId, dir, scale = 1.0) {
      const metaMap = window.SPECIES_META || {};
      const m = metaMap[speciesId] || metaMap.proto || {
        muzzle: { down: [0, -52], up: [0, -72], left: [-34, -56], right: [34, -56] },
        footRadiusPx: 24,
      };
      const arr = (m.muzzle && m.muzzle[dir]) || [0, -56];
      return {
        ox: arr[0] * scale,
        oy: arr[1] * scale,
        footRadiusPx: (m.footRadiusPx || 24) * scale,
      };
    }

    /**
     * Looks up animation clip `animName` in species package; if missing (e.g. Sweep/Dash/Throw/Stomp on fallback rig),
     * automatically falls back to `"Attack"`, then `"Idle"`.
     */
    getClip(animName, dir, speciesId = "proto") {
      const pkg = this.getRigPackage(speciesId);
      let set = pkg.model.animationSets.find((s) => s.name === animName);
      if (!set && animName !== "Attack") {
        set = pkg.model.animationSets.find((s) => s.name === "Attack");
      }
      if (!set) {
        set = pkg.model.animationSets[0];
      }
      if (!set) {
        return { name: "Idle", fps: 12, frames: 16, keys: {}, loop: true, isCombat: false };
      }
      const dClip = (set.dirs && set.dirs[dir]) || (set.dirs && set.dirs.down) || {
        fps: 12,
        frames: 16,
        keys: {},
      };
      return {
        name: set.name,
        fps: dClip.fps || 12,
        frames: dClip.frames || 16,
        keys: dClip.keys || {},
        loop: set.unity ? !!set.unity.loop : true,
        isCombat: set.unity ? !!set.unity.isCombat : false,
      };
    }

    poseBone(bone, keysForBone, frame, totalFrames, loop) {
      if (!keysForBone) {
        return { x: bone.x, y: bone.y, a: bone.a, l: bone.l };
      }
      const pts = Object.keys(keysForBone)
        .map(Number)
        .filter((n) => !Number.isNaN(n))
        .sort((a, b) => a - b);
      if (!pts.length) {
        return { x: bone.x, y: bone.y, a: bone.a, l: bone.l };
      }
      const f = Math.max(0, Math.min(totalFrames - 1, frame));
      if (keysForBone[f]) {
        const k = keysForBone[f];
        return {
          x: k.x ?? bone.x,
          y: k.y ?? bone.y,
          a: k.a ?? bone.a,
          l: k.l ?? bone.l,
        };
      }
      let p = null;
      let n = null;
      for (const x of pts) {
        if (x < f) p = x;
        if (x > f && n === null) n = x;
      }
      if (p === null && n === null) {
        return { x: bone.x, y: bone.y, a: bone.a, l: bone.l };
      }
      if (p === null) {
        if (loop && pts.length > 1) {
          const last = pts[pts.length - 1];
          const first = pts[0];
          const A = keysForBone[last];
          const B = keysForBone[first];
          const span = totalFrames - last + first;
          const rawT = span > 0 ? (f + (totalFrames - last)) / span : 0;
          const t = applyEase(rawT, A.ease || "linear");
          return {
            x: A.x + (B.x - A.x) * t,
            y: A.y + (B.y - A.y) * t,
            a: A.a + (B.a - A.a) * t,
            l: (A.l ?? bone.l) + ((B.l ?? bone.l) - (A.l ?? bone.l)) * t,
          };
        }
        const k = keysForBone[n];
        return { x: k.x, y: k.y, a: k.a, l: k.l ?? bone.l };
      }
      if (n === null) {
        if (loop && pts.length > 1) {
          const last = pts[pts.length - 1];
          const first = pts[0];
          const A = keysForBone[last];
          const B = keysForBone[first];
          const span = totalFrames - last + first;
          const rawT = span > 0 ? (f - last) / span : 0;
          const t = applyEase(rawT, A.ease || "linear");
          return {
            x: A.x + (B.x - A.x) * t,
            y: A.y + (B.y - A.y) * t,
            a: A.a + (B.a - A.a) * t,
            l: (A.l ?? bone.l) + ((B.l ?? bone.l) - (A.l ?? bone.l)) * t,
          };
        }
        const k = keysForBone[p];
        return { x: k.x, y: k.y, a: k.a, l: k.l ?? bone.l };
      }
      const A = keysForBone[p];
      const B = keysForBone[n];
      const t = applyEase((f - p) / (n - p), A.ease || "linear");
      return {
        x: A.x + (B.x - A.x) * t,
        y: A.y + (B.y - A.y) * t,
        a: A.a + (B.a - A.a) * t,
        l: (A.l ?? bone.l) + ((B.l ?? bone.l) - (A.l ?? bone.l)) * t,
      };
    }

    solveRig(dir, animName, frame, speciesId = "proto") {
      const pkg = this.getRigPackage(speciesId);
      const rig = pkg.model.rigsByDir[dir] || pkg.model.rigsByDir.down;
      const clip = this.getClip(animName, dir, speciesId);
      const W = {};
      const left = rig.bones.slice();
      let guard = 0;

      while (left.length && guard++ < 500) {
        let progressed = false;
        for (let i = left.length - 1; i >= 0; i--) {
          const b = left[i];
          if (b.p !== 0 && !W[b.p]) continue;
          const P = b.p === 0 ? { tx: 0, ty: 0, wa: 0 } : W[b.p];
          const q = this.poseBone(b, clip.keys[String(b.id)], frame, clip.frames, clip.loop);
          const c = Math.cos(P.wa * D);
          const s = Math.sin(P.wa * D);
          const hx = P.tx + q.x * c - q.y * s;
          const hy = P.ty + q.x * s + q.y * c;
          const wa = P.wa + q.a;
          const tx = hx + q.l * Math.cos(wa * D);
          const ty = hy + q.l * Math.sin(wa * D);
          W[b.id] = {
            ...b,
            ...q,
            hx,
            hy,
            tx,
            ty,
            wa,
            len: Math.hypot(tx - hx, ty - hy),
          };
          left.splice(i, 1);
          progressed = true;
        }
        if (!progressed) break;
      }

      let footY = 40;
      if (W[5] && W[6]) {
        footY = Math.max(W[5].ty, W[6].ty) + 8;
      } else {
        for (const b of Object.values(W)) {
          if (b.ty > footY) footY = b.ty;
        }
      }

      return { W, blocks: rig.blocks, footY, pkg };
    }

    groupBlockAllows(blockId, variantOverrides, speciesId = "proto") {
      const pkg = this.getRigPackage(speciesId);
      const groups = pkg.model.groupBlocks || [];
      const memberGroups = groups.filter((g) =>
        (g.variants || []).some((v) => (v.blockIds || []).includes(blockId))
      );
      if (!memberGroups.length) return true;
      return memberGroups.every((g) => {
        const activeVarName =
          (variantOverrides && variantOverrides[g.name]) !== undefined
            ? variantOverrides[g.name]
            : g.defaultVariant;
        if (!activeVarName) return false;
        const activeVar = (g.variants || []).find((v) => v.name === activeVarName);
        return !!(activeVar && (activeVar.blockIds || []).includes(blockId));
      });
    }

    renderCreature(ctx, opts) {
      const {
        speciesId = "proto",
        dir = "down",
        animName = "Idle",
        frame = 0,
        groundScreenX = 0,
        groundScreenY = 0,
        scale = 1.0,
        slopeTiltRad = 0,
        variantOverrides = null,
        tintFilter = null,
        alpha = 1.0,
      } = opts;

      // Fallback GroupBlock override if a species doesn't have its own package loaded
      const effectiveVariants =
        !this.hasDedicatedPackage(speciesId) && FALLBACK_SPECIES_VARIANTS[speciesId]
          ? FALLBACK_SPECIES_VARIANTS[speciesId]
          : variantOverrides;

      const solved = this.solveRig(dir, animName, frame, speciesId);
      const { W, blocks, footY, pkg } = solved;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(groundScreenX, groundScreenY);
      if (slopeTiltRad) {
        ctx.rotate(slopeTiltRad);
      }
      ctx.scale(scale, scale);
      ctx.translate(0, -footY);

      if (tintFilter) {
        ctx.filter = tintFilter;
      }

      const orderedBlocks = blocks
        .filter((k) => k.visible !== false && this.groupBlockAllows(k.id, effectiveVariants, speciesId))
        .slice()
        .sort((a, b) => (a.z || 0) - (b.z || 0) || a.id - b.id);

      for (const k of orderedBlocks) {
        const w = W[k.b];
        if (!w) continue;
        const img = k.img ? pkg.images[k.img] : null;
        const r0 = w.len;

        ctx.save();
        ctx.translate(w.hx, w.hy);
        ctx.rotate(w.wa * D);
        ctx.translate(r0 * 0.5 + (k.ix || 0), k.iy || 0);
        ctx.rotate((k.ir || 0) * D);
        if (k.fx) {
          ctx.scale(-1, 1);
        }

        if (img && img.complete && img.naturalWidth > 0) {
          const isScale = k.is || 1;
          const dw = img.naturalWidth * isScale;
          const dh = img.naturalHeight * isScale;
          ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        } else {
          ctx.fillStyle = k.col || "#2dd4bf";
          ctx.beginPath();
          ctx.ellipse(0, 0, Math.max(12, r0 * 0.45), Math.max(10, (k.h || 28) * 0.4), 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.restore();
      return solved;
    }
  }

  window.FALLBACK_SPECIES_VARIANTS = FALLBACK_SPECIES_VARIANTS;
  window.BoneAnimatorRuntime = BoneAnimatorRuntime;
})();
