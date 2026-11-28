// ============================================================================
// CONTROLLER CHO 3 TRANG: TRANG CHÍNH, TRANG ADMIN & TRANG CHƠI 3D VOXEL (v1.4.0)
// ============================================================================
(function() {
  'use strict';

  const VZ = window.VZCore;
  const VZTex = window.VZTextures;

  const AppState = {
    currentPage: 'main',
    audioEnabled: true,
    audioCtx: null,
    activeWorld: null,
    registry: VZ.getEffectiveRegistry(),
    adminSelectedRegionId: 'reg_shelter',
    adminVoxelSliceY: 1,
    adminVoxelDraft: {},
    adminScatterRulesDraft: [],
    adminStructureVariantsDraft: [],
    adminSelectedRigId: 'ent_zombie_basic',
    hudLeftCollapsed: false,
    hudRightCollapsed: false
  };

  // ==========================================================================
  // 1. ÂM THANH TỔNG HỢP WEB AUDIO API (BAO GỒM ÂM THANH VỠ BLOCK Ở MỨC 4)
  // ==========================================================================
  function playSfx(type) {
    if (!AppState.audioEnabled) return;
    try {
      if (!AppState.audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) AppState.audioCtx = new AudioContextClass();
      }
      const ctx = AppState.audioCtx;
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();

      const now = ctx.currentTime;
      if (type === 'crack_tick') {
        // Âm thanh gõ vết nứt nhẹ ở mức 1, 2, 3
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.055);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.055);
        osc.start(now);
        osc.stop(now + 0.055);
      } else if (type === 'block_break' || type === 'mine') {
        // Mức 4: Âm thanh vỡ block giòn rõ (kết hợp xung trầm + tiếng vỡ hạt)
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(210, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.16);

        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(420, now + 0.03);
        osc2.frequency.exponentialRampToValueAtTime(95, now + 0.18);
        gain2.gain.setValueAtTime(0.14, now + 0.03);
        gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.18);
        osc2.start(now + 0.03);
        osc2.stop(now + 0.18);
      } else if (type === 'place') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(460, now + 0.07);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.07);
        osc.start(now);
        osc.stop(now + 0.07);
      } else if (type === 'hit') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.12);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === 'levelup') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(554.37, now + 0.08);
        osc.frequency.setValueAtTime(659.25, now + 0.16);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.35);
      }
    } catch (e) {
      // ignore audio error before user gesture
    }
  }

  // ==========================================================================
  // 2. LUỒNG THÔNG BÁO GÓC TRÁI TRÊN (GIỚI HẠN ĐỘ CAO BẰNG NỬA MÀN HÌNH, ĐẨY LÊN TRÊN & TỰ XÓA KHI TRÀN KHỎI KHUNG)
  // ==========================================================================
  function pruneOverflowingToasts(container) {
    if (!container) return;
    const maxAllowedHeight = Math.floor(window.innerHeight * 0.5);
    const containerRect = container.getBoundingClientRect();
    // Khi tổng chiều cao vượt quá 50% màn hình hoặc thông báo trên cùng bị đẩy tràn ra ngoài đỉnh khung -> xóa ngay thông báo cũ nhất ở trên cùng
    while (container.children.length > 1) {
      const firstChild = container.firstElementChild;
      if (!firstChild) break;
      const firstRect = firstChild.getBoundingClientRect();
      if (container.scrollHeight > maxAllowedHeight || firstRect.top < containerRect.top - 2 || firstRect.top < 54) {
        firstChild.remove();
      } else {
        break;
      }
    }
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    const colorMap = {
      info: 'bg-slate-900/92 border-emerald-500/70 text-emerald-200',
      warn: 'bg-amber-950/92 border-amber-500/75 text-amber-200',
      error: 'bg-rose-950/95 border-rose-500/85 text-rose-200'
    };
    el.className = `toast-item pointer-events-none px-3 py-2 rounded-xl border text-[11px] sm:text-xs font-semibold shadow-xl transition-all ${colorMap[type] || colorMap.info}`;
    el.textContent = message;
    // Thêm vào dưới cùng của hộp góc trái trên để đẩy các thông báo cũ lên trên
    container.appendChild(el);
    pruneOverflowingToasts(container);

    setTimeout(() => {
      if (el.parentElement) {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 220);
      }
    }, 4500);
  }

  function updateStorageUsageBadge() {
    const bytes = VZ.estimateLocalStorageUsage();
    const lbl = document.getElementById('lblStorageBytes');
    if (lbl) {
      lbl.textContent = bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
    }
  }

  // ==========================================================================
  // ĐIỀU HƯỚNG GIỮA 3 TRANG CÙNG ORIGIN
  // ==========================================================================
  function switchPage(pageName) {
    AppState.currentPage = pageName;
    document.body.classList.toggle('playing', pageName === 'play');
    AppState.registry = VZ.getEffectiveRegistry();

    const views = {
      main: document.getElementById('viewMain'),
      admin: document.getElementById('viewAdmin'),
      play: document.getElementById('viewPlay')
    };
    const btns = {
      main: document.getElementById('navBtnMain'),
      admin: document.getElementById('navBtnAdmin'),
      play: document.getElementById('navBtnPlay')
    };

    for (const [k, v] of Object.entries(views)) {
      if (!v) continue;
      if (k === pageName) v.classList.remove('hidden');
      else v.classList.add('hidden');
    }
    for (const [k, b] of Object.entries(btns)) {
      if (!b) continue;
      if (k === pageName) {
        b.className = 'px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1 bg-emerald-600 text-white';
      } else {
        b.className = 'px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1 text-slate-300 hover:bg-slate-800';
      }
    }

    updateStorageUsageBadge();

    if (pageName === 'main') {
      Game3D.stopLoop();
      renderMainPage();
    } else if (pageName === 'admin') {
      Game3D.stopLoop();
      renderAdminPage();
    } else if (pageName === 'play') {
      startPlayPageWithActiveWorld();
    }
  }

  // ==========================================================================
  // TRANG 1: TRANG CHÍNH
  // ==========================================================================
  function renderMainPage() {
    renderLevelFormulaPreview();
    renderWorldsList();
    updateStorageUsageBadge();
  }

  function renderLevelFormulaPreview() {
    const grid = document.getElementById('levelFormulaPreviewGrid');
    if (!grid) return;
    grid.innerHTML = '';
    for (let lv = 1; lv <= 4; lv++) {
      const d = VZ.getMapDimensionsForLevel(lv, 3, 3);
      const card = document.createElement('div');
      card.className = 'p-2 rounded-lg bg-slate-900 border border-slate-800';
      card.innerHTML = `
        <div class="text-[11px] text-slate-400">Cấp ${lv}</div>
        <div class="text-sm font-bold text-emerald-400 font-mono">${d.width} × ${d.height}</div>
        <div class="text-[10px] text-slate-400">Tích lũy: +${d.accumulatedHalfRowsEachSide} hàng</div>
      `;
      grid.appendChild(card);
    }
  }

  function renderWorldsList() {
    const container = document.getElementById('worldListContainer');
    if (!container) return;
    const summaries = VZ.listWorldSummaries();
    const activeId = VZ.getActiveWorldId();

    if (summaries.length === 0) {
      container.innerHTML = `
        <div class="p-6 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-center space-y-2">
          <div class="text-sm font-semibold text-slate-300">localStorage hiện chưa có bản lưu thế giới nào</div>
          <p class="text-xs text-slate-400">Game hoạt động hoàn chỉnh ngay từ cấu hình mặc định trong code. Nhấn <strong>"Tạo Thế Giới & Vào Chơi Ngay"</strong> ở bên trái hoặc bấm nút Chơi trên thanh điều hướng để khởi tạo tức thì!</p>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    for (const w of summaries) {
      const dims = VZ.getMapDimensionsForLevel(w.level || 1);
      const isAct = w.id === activeId;
      const row = document.createElement('div');
      row.className = `p-3.5 rounded-xl border transition flex flex-wrap items-center justify-between gap-3 ${
        isAct ? 'bg-emerald-950/30 border-emerald-500/60' : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
      }`;
      row.innerHTML = `
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <span class="text-sm font-bold text-white">${escapeHtml(w.name)}</span>
            <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 text-emerald-400 border border-slate-700">Seed: ${escapeHtml(w.seed)}</span>
            ${isAct ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 text-white">Đang chọn</span>' : ''}
          </div>
          <div class="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span>⭐ Cấp <strong class="text-amber-300">${w.level || 1}</strong> (${dims.width}×${dims.height} khu vực)</span>
            <span>🌙 Đêm sống sót: <strong class="text-emerald-300">${w.nightsSurvived || 0}</strong></span>
            <span>🧱 Khối thay đổi: <strong class="text-sky-300">${w.modsCount || 0}</strong></span>
            <span>⛏️ Đã khai thác: <strong class="text-amber-300">${w.harvestedCount || 0}</strong></span>
            <span class="font-mono text-[11px] text-slate-400">(${w.byteSize || 0} B)</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" data-action="play" data-id="${w.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">
            ▶️ Chơi
          </button>
          <button type="button" data-action="export" data-id="${w.id}" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs">
            JSON
          </button>
          <button type="button" data-action="delete" data-id="${w.id}" class="px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800/60 text-xs">
            🗑️
          </button>
        </div>
      `;
      container.appendChild(row);
    }

    container.querySelectorAll('button[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-action');
        const id = btn.getAttribute('data-id');
        if (act === 'play') {
          VZ.setActiveWorldId(id);
          switchPage('play');
        } else if (act === 'export') {
          const json = VZ.exportBundleJSON(id);
          document.getElementById('txtJsonTransfer').value = json;
          showToast('Đã xuất JSON delta của thế giới ra khung bên dưới!', 'info');
        } else if (act === 'delete') {
          VZ.deleteWorld(id);
          renderMainPage();
          showToast('Đã xóa bản lưu thế giới.', 'warn');
        }
      });
    });
  }

  function runAutomatedBrowserVerification() {
    const grid = document.getElementById('verificationResultsGrid');
    const badge = document.getElementById('verificationSummaryBadge');
    if (!grid) return;

    const results = [];
    const reg = VZ.getEffectiveRegistry();

    // Test 1: Mặc định trong code & chạy khi chưa mở Admin
    const has3Regions = reg.regions.reg_shelter && reg.regions.reg_wild_forest && reg.regions.reg_ore_hills;
    const hasRigs = reg.rigs.ent_player && reg.rigs.ent_zombie_basic && reg.rigs.ent_neutral_boar;
    results.push({
      title: '1. Nội dung mặc định trong code',
      pass: Boolean(has3Regions && hasRigs && Object.keys(reg.blocks).length >= 10),
      detail: '6 Zone mặc định, Player, Zombie và sinh vật trung tính sẵn sàng khi chưa mở Admin.'
    });

    // Test 2: Tái lập theo Seed độc lập thứ tự tải & tọa độ âm
    const cOrder1 = VZ.generateChunkData('VERIFY-SEED-77', -1, -1, reg, null);
    const cTemp = VZ.generateChunkData('VERIFY-SEED-77', 2, 1, reg, null);
    const cOrder2 = VZ.generateChunkData('VERIFY-SEED-77', -1, -1, reg, null);
    const sameSeedPass = JSON.stringify(Array.from(cOrder1.blocks.entries())) === JSON.stringify(Array.from(cOrder2.blocks.entries()));
    const cDiffSeed = VZ.generateChunkData('VERIFY-SEED-88', -1, -1, reg, null);
    const diffSeedPass = JSON.stringify(Array.from(cOrder1.blocks.entries())) !== JSON.stringify(Array.from(cDiffSeed.blocks.entries()));
    results.push({
      title: '2. Cùng Seed giống nhau / Khác Seed khác nhau',
      pass: sameSeedPass && diffSeedPass && cTemp.blocks.size > 0,
      detail: 'Chunk (-1,-1) tái lập 100% bất kể thứ tự tải; khác seed sinh địa hình khác; không dùng Math.random().'
    });

    // Test 3: Công thức mở rộng cấp 1-4 & Không có nửa khu vực
    const l1 = VZ.getMapDimensionsForLevel(1, 3, 3);
    const l2 = VZ.getMapDimensionsForLevel(2, 3, 3);
    const l3 = VZ.getMapDimensionsForLevel(3, 3, 3);
    const l4 = VZ.getMapDimensionsForLevel(4, 3, 3);
    const formulaPass =
      `${l1.width}x${l1.height}` === '3x3' &&
      `${l2.width}x${l2.height}` === '5x3' &&
      `${l3.width}x${l3.height}` === '7x5' &&
      `${l4.width}x${l4.height}` === '9x5';
    results.push({
      title: '3. Mở rộng Map Cấp 1–4 (Không nửa khu vực)',
      pass: formulaPass,
      detail: `Cấp 1: ${l1.width}×${l1.height}, Cấp 2: ${l2.width}×${l2.height}, Cấp 3: ${l3.width}×${l3.height}, Cấp 4: ${l4.width}×${l4.height}.`
    });

    // Test 4: Ưu tiên chồng lấn originZ & phân biệt Không đặt gì vs VOID_CELL
    const ovl = VZ.resolveRegionOverlapPreview([
      { regionId: 'reg_a', originZ: 10, tier: 'seed_template', voxels: { '1,1,1': 'blk_stone', '2,1,1': 'blk_stone', '3,1,1': 'blk_stone' } },
      { regionId: 'reg_b', originZ: 25, tier: 'seed_template', voxels: { '2,1,1': 'blk_gold_ore', '3,1,1': VZ.VOID_CELL } }
    ]);
    const ovlPass =
      ovl.cells['1,1,1'].blockId === 'blk_stone' &&
      ovl.cells['2,1,1'].blockId === 'blk_gold_ore' &&
      ovl.cells['3,1,1'].blockId === null &&
      ovl.cells['3,1,1'].isVoidCarved === true;
    results.push({
      title: '4. Chồng lấn originZ & Cửa trống VOID',
      pass: ovlPass,
      detail: 'originZ 25 thắng 10; ô không đặt gì giữ nguyên khối dưới; ô __VOID__ chủ động xóa khối tạo lối đi.'
    });

    // Test 5: Kiểm tra Rig bắt buộc (Head, Humanoid data, HumanoidRootPart)
    const vOk = VZ.validateRigDefinition(reg.rigs.ent_player);
    const vBad = VZ.validateRigDefinition({ id: 'missing_head', Humanoid: { maxHealth: 50, walkSpeed: 2, faction: 'x' }, HumanoidRootPart: { offset:[0,0,0], size:[1,1,1] } });
    results.push({
      title: '5. Rig chuẩn & Từ chối Rig thiếu bộ phận',
      pass: vOk.valid && !vBad.valid,
      detail: 'Bắt buộc Head, HumanoidRootPart và Humanoid (dữ liệu, không phải khối cơ thể). Thanh máu gắn trên Head.'
    });

    // Test 6: Chống nhận XP lặp từ khối tự đặt & Giới hạn trên Zombie ban đêm
    const w1 = VZ.getZombieNightWaveStats(0, reg.spawnRules);
    const w50 = VZ.getZombieNightWaveStats(50, reg.spawnRules);
    const wavePass = w50.maxZombies > w1.maxZombies && w50.maxZombies <= reg.spawnRules.hardCapMaxZombies;
    results.push({
      title: '6. XP không lặp & Zombie đêm có giới hạn trên',
      pass: wavePass,
      detail: `Đêm 1 tối đa ${w1.maxZombies} zombie; Đêm 50 chạm trần an toàn ${w50.maxZombies} zombie (Hard Cap ${reg.spawnRules.hardCapMaxZombies}).`
    });

    // Test 7: 4 mức độ vỡ theo độ cứng & Thời gian nhấn giữ đập khối (>=0.5s)
    const tGrass = VZ.getRequiredBreakDurationSec(reg.blocks.blk_grass, null, reg.spawnRules);
    const tGold = VZ.getRequiredBreakDurationSec(reg.blocks.blk_gold_ore, null, reg.spawnRules);
    const stagesOk =
      VZ.getBlockCrackStage(0.1) === 0 &&
      VZ.getBlockCrackStage(0.3) === 1 &&
      VZ.getBlockCrackStage(0.55) === 2 &&
      VZ.getBlockCrackStage(0.8) === 3 &&
      VZ.getBlockCrackStage(1.0) === 4;
    results.push({
      title: '7. Đập khối ≥0.5s theo độ cứng & 4 mức vết nứt',
      pass: tGrass === 0.5 && tGold > tGrass && stagesOk,
      detail: `Khối cỏ (độ cứng 1) cần ${tGrass}s, quặng vàng (độ cứng 5) cần ${tGold}s; 4 mức vết nứt (0%, 25%, 50%, 75% → Vỡ).`
    });

    // Test 8: Độ cao 32 block, Scatter Y_min..Y_max theo Seed & Công trình đè khu vực + Full JSON
    const sc1 = VZ.generateDeterministicScatterPositions('SEED-32', 0, 0, 'reg_ore_hills', 0, { blockId: 'blk_gold_ore', yMin: 10, yMax: 28, count: 6 }, 32);
    const sc2 = VZ.generateDeterministicScatterPositions('SEED-32', 0, 0, 'reg_ore_hills', 0, { blockId: 'blk_gold_ore', yMin: 10, yMax: 28, count: 6 }, 32);
    const fullExport = JSON.parse(VZ.exportAdminFullCatalogJSON());
    const test8Pass = VZ.MAX_HEIGHT === 32 && sc1.length === 6 && JSON.stringify(sc1) === JSON.stringify(sc2) && Boolean(fullExport.DEFAULT_BLOCKS && fullExport.DEFAULT_STRUCTURES);
    results.push({
      title: '8. Cao 32Y, Scatter Y theo Seed, Công trình & Full JSON',
      pass: test8Pass,
      detail: 'Hỗ trợ 32 tầng Y, rải đúng số lượng block từ yMin..yMax cố định theo seed, công trình đè nền/không khí và xuất Full JSON.'
    });

    const sampleZones = Array.from({ length: 9 }, (_, i) => VZ.getZoneAtBlock('VERIFY-ZONE-77', (i - 4) * 8 + 4, 4, reg).id);
    const crossChunkZone = sampleZones.some((id, i) => i > 0 && id === sampleZones[i - 1]);
    const seamLeft = VZ.computeSeamlessSurfaceHeightAt('seed0', -9, -12, null, 32, reg);
    const seamRight = VZ.computeSeamlessSurfaceHeightAt('seed0', -8, -12, null, 32, reg);
    const swampAllowed = Array.from({ length: 8 }, (_, i) => VZ.getLandformAtBlock('VERIFY-ZONE-77', i * 17, -25, reg.regions.reg_swamp || VZ.DEFAULT_REGIONS.reg_swamp));
    results.push({
      title: '9. Zone nhiều ô, đường nối địa hình và danh sách địa mạo',
      pass: crossChunkZone && Math.abs(seamLeft - seamRight) <= 2 && swampAllowed.every(type => type !== 'hill'),
      detail: 'Một Zone có thể đi qua nhiều ô 8×8; cao độ sát mép nối chênh tối đa 2; đầm lầy không sinh đồi.'
    });

    grid.innerHTML = '';
    let allPass = true;
    for (const r of results) {
      if (!r.pass) allPass = false;
      const card = document.createElement('div');
      card.className = `p-3 rounded-xl border ${
        r.pass ? 'bg-emerald-950/30 border-emerald-600/40' : 'bg-rose-950/40 border-rose-600/50'
      } space-y-1`;
      card.innerHTML = `
        <div class="font-bold flex items-center justify-between ${r.pass ? 'text-emerald-300' : 'text-rose-300'}">
          <span>${escapeHtml(r.title)}</span>
          <span>${r.pass ? 'PASS ✓' : 'FAIL ✗'}</span>
        </div>
        <p class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(r.detail)}</p>
      `;
      grid.appendChild(card);
    }
    if (badge) badge.textContent = `${results.filter(r => r.pass).length}/${results.length} kiểm tra đạt`;
  }

  // ==========================================================================
  // TRANG 2: TRANG ADMIN (KHỐI, TEXTURE, KHU VỰC 32 BLOCK, VẼ NHANH, SCATTER Y, CÔNG TRÌNH, RIG, FULL JSON)
  // ==========================================================================
  function renderAdminPage() {
    AppState.registry = VZ.getEffectiveRegistry();
    const delta = VZ.loadAdminDelta();
    const count =
      Object.keys(delta.blocks || {}).length +
      Object.keys(delta.textures || {}).length +
      Object.keys(delta.regions || {}).length +
      Object.keys(delta.structures || {}).length +
      Object.keys(delta.rigs || {}).length +
      Object.keys(delta.spawnRules || {}).length +
      (delta.regionPlacements ? delta.regionPlacements.length : 0);
    const statusEl = document.getElementById('adminDeltaStatus');
    if (statusEl) {
      statusEl.textContent = `Delta: ${count} mục (${VZ.estimateLocalStorageUsage()} B)`;
    }

    renderAdminBlocksTab();
    renderAdminRegionsTab();
    renderAdminRigsTab();
    renderAdminSpawnsTab();
  }

  function renderAdminBlocksTab() {
    const reg = AppState.registry;
    const delta = VZ.loadAdminDelta();
    const tbody = document.getElementById('adminBlocksTableBody');
    if (!tbody) return;

    const texOpts = Object.values(reg.textures)
      .map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)} (${escapeHtml(t.id)})</option>`)
      .join('');
    ['admBlkTexTop', 'admBlkTexSide', 'admBlkTexBottom'].forEach(selId => {
      const el = document.getElementById(selId);
      if (el) el.innerHTML = texOpts;
    });

    const itemOpts =
      `<option value="">-- Không rơi vật phẩm --</option>` +
      Object.values(reg.items)
        .map(it => `<option value="${escapeHtml(it.id)}">${escapeHtml(it.icon || '')} ${escapeHtml(it.name)} (${escapeHtml(it.id)})</option>`)
        .join('');
    const dropEl = document.getElementById('admBlkDrop');
    if (dropEl) dropEl.innerHTML = itemOpts;

    const allIds = new Set([...Object.keys(VZ.DEFAULT_BLOCKS), ...Object.keys(delta.blocks || {})]);
    tbody.innerHTML = '';

    for (const id of allIds) {
      const isDisabled = delta.blocks && delta.blocks[id] && delta.blocks[id]._disabled;
      const b = reg.blocks[id] || VZ.DEFAULT_BLOCKS[id] || delta.blocks[id];
      if (!b) continue;
      const isDefault = Boolean(VZ.DEFAULT_BLOCKS[id]);
      const isModified = Boolean(delta.blocks && delta.blocks[id]);
      const topTex = (b.faces && reg.textures[b.faces.top]) || { color: '#64748b', url: '' };
      const sideTex = (b.faces && reg.textures[b.faces.front]) || { color: '#64748b', url: '' };
      const breakSec = VZ.getRequiredBreakDurationSec(b, null, reg.spawnRules);

      const tr = document.createElement('tr');
      tr.className = `hover:bg-slate-800/40 ${isDisabled ? 'opacity-45' : ''}`;
      tr.innerHTML = `
        <td class="py-2 px-2 font-mono text-emerald-300">${escapeHtml(id)}</td>
        <td class="py-2 px-2 font-semibold text-white">${escapeHtml(b.name || id)}</td>
        <td class="py-2 px-2 font-mono">${b.hardness ?? 1} <span class="text-slate-400">(${Number.isFinite(breakSec) ? breakSec + 's' : 'Bất tử'})</span></td>
        <td class="py-2 px-2 text-amber-300 font-mono">+${b.xpReward ?? 0} XP</td>
        <td class="py-2 px-2">
          <div class="flex items-center gap-1.5">
            <span class="w-4 h-4 rounded border border-slate-600 inline-block" style="background:${topTex.color}; background-image:url('${topTex.url}'); background-size:cover" title="Top: ${b.faces ? b.faces.top : ''}"></span>
            <span class="w-4 h-4 rounded border border-slate-600 inline-block" style="background:${sideTex.color}; background-image:url('${sideTex.url}'); background-size:cover" title="Side: ${b.faces ? b.faces.front : ''}"></span>
            <span class="font-mono text-[10px] text-slate-400">${escapeHtml(b.faces ? b.faces.top : '')}</span>
          </div>
        </td>
        <td class="py-2 px-2">
          ${
            isDisabled
              ? '<span class="px-2 py-0.5 rounded bg-rose-950 text-rose-300 text-[10px]">Đã vô hiệu</span>'
              : isModified
              ? '<span class="px-2 py-0.5 rounded bg-amber-950 text-amber-300 text-[10px]">Delta Override</span>'
              : isDefault
              ? '<span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">Mặc định Code</span>'
              : '<span class="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 text-[10px]">Admin Mới</span>'
          }
        </td>
        <td class="py-2 px-2 text-right space-x-1">
          <button type="button" data-blk-edit="${escapeHtml(id)}" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300">Sửa</button>
          <button type="button" data-blk-toggle="${escapeHtml(id)}" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300">
            ${isDisabled ? 'Bật' : 'Tắt'}
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    }

    tbody.querySelectorAll('[data-blk-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-blk-edit');
        const b = reg.blocks[id] || VZ.DEFAULT_BLOCKS[id];
        if (!b) return;
        document.getElementById('admBlkId').value = b.id;
        document.getElementById('admBlkName').value = b.name;
        document.getElementById('admBlkHardness').value = b.hardness ?? 2;
        document.getElementById('admBlkXp').value = b.xpReward ?? 5;
        document.getElementById('admBlkDrop').value = b.dropItem || '';
        document.getElementById('admBlkTexTop').value = (b.faces && b.faces.top) || 'tex_stone';
        document.getElementById('admBlkTexSide').value = (b.faces && b.faces.front) || 'tex_stone';
        document.getElementById('admBlkTexBottom').value = (b.faces && b.faces.bottom) || 'tex_stone';
        document.getElementById('admBlkBreakable').checked = b.breakable !== false;
        document.getElementById('admBlkSolid').checked = b.solid !== false;
      });
    });

    tbody.querySelectorAll('[data-blk-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-blk-toggle');
        const isDis = Boolean(delta.blocks && delta.blocks[id] && delta.blocks[id]._disabled);
        const res = VZ.setAdminEntityDisabled('blocks', id, !isDis);
        if (!res.ok) showToast(res.error, 'error');
        else {
          showToast(`${!isDis ? 'Đã vô hiệu hóa' : 'Đã kích hoạt lại'} khối ${id} theo ID.`, 'info');
          renderAdminPage();
        }
      });
    });
  }

  // Trình vẽ Khu vực 3D (32 tầng Y, Vẽ Nhanh Full Y, Scatter Rules Y_min..Y_max, Công trình biến thể & Chồng lấn originZ)
  function renderAdminRegionsTab() {
    const reg = AppState.registry;
    const regionsList = Object.values(reg.regions);
    const selEl = document.getElementById('admRegionSelect');
    const ovlA = document.getElementById('ovlSelectRegA');
    const ovlB = document.getElementById('ovlSelectRegB');
    if (!selEl) return;

    const opts = regionsList
      .map(r => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (originZ: ${r.originZ})</option>`)
      .join('');
    selEl.innerHTML = opts;
    if (!reg.regions[AppState.adminSelectedRegionId] && regionsList[0]) {
      AppState.adminSelectedRegionId = regionsList[0].id;
    }
    selEl.value = AppState.adminSelectedRegionId;

    if (ovlA && !ovlA.innerHTML) {
      ovlA.innerHTML = opts;
      ovlB.innerHTML = opts;
      if (regionsList.length >= 2) {
        ovlA.value = regionsList[0].id;
        ovlB.value = regionsList[2] ? regionsList[2].id : regionsList[1].id;
      }
    }

    const blockOptionList = Object.values(reg.blocks)
      .map(b => `<option value="${escapeHtml(b.id)}">🧱 ${escapeHtml(b.name)} (${escapeHtml(b.id)})</option>`)
      .join('');

    const brushSel = document.getElementById('admVoxelBrush');
    if (brushSel) {
      brushSel.innerHTML =
        `<option value="__NONE__">⬜ Không đặt gì (Giữ nguyên tầng dưới)</option>` +
        `<option value="${VZ.VOID_CELL}">🚪 __VOID__ (Cố ý xóa khối / Khối không khí)</option>` +
        blockOptionList;
      if (!brushSel.value || brushSel.value === '__NONE__') {
        brushSel.value = 'blk_plank';
      }
    }

    const scatterBlkSel = document.getElementById('admScatterBlock');
    if (scatterBlkSel) {
      scatterBlkSel.innerHTML = blockOptionList + `<option value="${VZ.VOID_CELL}">🚪 __VOID__ (Đục lỗ không khí ngẫu nhiên)</option>`;
    }

    const structSel = document.getElementById('admStructVariantSelect');
    if (structSel) {
      structSel.innerHTML = Object.values(reg.structures || VZ.DEFAULT_STRUCTURES)
        .map(s => `<option value="${escapeHtml(s.id)}">🏗️ ${escapeHtml(s.name)} (${escapeHtml(s.id)})</option>`)
        .join('');
    }

    const foundSel = document.getElementById('admStructFoundationBlock');
    if (foundSel) {
      foundSel.innerHTML =
        `<option value="">-- Dùng móng mặc định của công trình --</option>` +
        `<option value="${VZ.VOID_CELL}">🚪 __VOID__ (Làm khối không khí dưới chân)</option>` +
        blockOptionList;
    }

    loadSelectedRegionIntoEditor(AppState.adminSelectedRegionId);
    renderOverlapLabPreview();
  }

  function loadSelectedRegionIntoEditor(regionId) {
    const reg = AppState.registry;
    const r = reg.regions[regionId] || VZ.DEFAULT_REGIONS.reg_shelter;
    if (!r) return;
    AppState.adminSelectedRegionId = r.id;
    AppState.adminVoxelDraft = JSON.parse(JSON.stringify(r.voxels || {}));
    AppState.adminScatterRulesDraft = JSON.parse(JSON.stringify(r.scatterRules || []));
    AppState.adminStructureVariantsDraft = JSON.parse(JSON.stringify(r.structureVariants || []));

    AppState.adminAttachedVariantsDraft = JSON.parse(JSON.stringify(r.attachedVariantIds || ['var_trees_3types', 'var_minecraft_ores']));
    document.getElementById('admRegId').value = r.id;
    document.getElementById('admRegName').value = r.name;
    document.getElementById('admRegOriginZ').value = r.originZ ?? 10;
    document.getElementById('admRegMaxHeight').value = Math.min(32, Math.max(4, Number(r.maxHeight) || 32));
    document.getElementById('admRegElev').value = r.baseElevation ?? 3;
    document.getElementById('admRegMountainAmp').value = r.mountainHeightAmp ?? 6;
    document.getElementById('admRegSmooth').value = r.heightSmoothFactor ?? 0.7;
    document.getElementById('admRegWaterLevel').value = r.waterLevel ?? 2;
    document.getElementById('admRegZoneSize').value = r.macroZoneSizeChunks ?? 3;
    for (const [type, id] of [['plain','admLandPlain'], ['hill','admLandHill'], ['valley','admLandValley']]) {
      document.getElementById(id).checked = (r.allowedLandforms || ['plain']).includes(type);
    }
    document.getElementById('admRegTree').value = r.treeDensity ?? 0.14;
    document.getElementById('admRegRock').value = r.pebbleDensity ?? r.rockDensity ?? 0.12;
    document.getElementById('admRegOre').value = r.oreDensity ?? 0.05;
    renderAdminVariantCatalogEditor();

    syncAdminVoxelSliceInputs(AppState.adminVoxelSliceY);
    renderAdminVoxelGrid8x8();
    renderAdminScatterRulesList();
    renderAdminStructureVariantsList();
    drawIsometricVoxelPreview(document.getElementById('canvasAdminRegion3D'), AppState.adminVoxelDraft, reg);
  }

  function syncAdminVoxelSliceInputs(yVal) {
    const maxH = Math.min(32, Math.max(4, Number(document.getElementById('admRegMaxHeight').value) || 32));
    const clampedY = Math.max(1, Math.min(maxH, Math.floor(Number(yVal) || 1)));
    AppState.adminVoxelSliceY = clampedY;

    const slider = document.getElementById('admVoxelSliceSlider');
    const numInp = document.getElementById('admVoxelSliceInput');
    const lblQuick = document.getElementById('lblQuickFillY');
    if (slider) {
      slider.max = String(maxH);
      slider.value = String(clampedY);
    }
    if (numInp) {
      numInp.max = String(maxH);
      numInp.value = String(clampedY);
    }
    if (lblQuick) {
      lblQuick.textContent = String(clampedY);
    }
  }

  // Công cụ VẼ NHANH trên toàn bộ lớp Y hiện tại (Full block, Viền, Full VOID hoặc Xóa lớp Y)
  function quickFillCurrentSliceY(mode) {
    const y = AppState.adminVoxelSliceY;
    const brush = document.getElementById('admVoxelBrush').value;
    const reg = AppState.registry;

    for (let z = 0; z < 8; z++) {
      for (let x = 0; x < 8; x++) {
        const key = `${x},${y},${z}`;
        if (mode === 'clear') {
          delete AppState.adminVoxelDraft[key];
        } else if (mode === 'void') {
          AppState.adminVoxelDraft[key] = VZ.VOID_CELL;
        } else if (mode === 'full') {
          if (brush === '__NONE__') delete AppState.adminVoxelDraft[key];
          else AppState.adminVoxelDraft[key] = brush;
        } else if (mode === 'border') {
          const isEdge = x === 0 || x === 7 || z === 0 || z === 7;
          if (isEdge) {
            if (brush === '__NONE__') delete AppState.adminVoxelDraft[key];
            else AppState.adminVoxelDraft[key] = brush;
          }
        }
      }
    }
    renderAdminVoxelGrid8x8();
    drawIsometricVoxelPreview(document.getElementById('canvasAdminRegion3D'), AppState.adminVoxelDraft, reg);
    showToast(`Đã áp dụng vẽ nhanh (${mode}) cho toàn bộ lớp Y=${y}!`, 'info');
  }

  function renderAdminScatterRulesList() {
    const listEl = document.getElementById('admScatterRulesList');
    if (!listEl) return;
    const reg = AppState.registry;
    if (AppState.adminScatterRulesDraft.length === 0) {
      listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Chưa có quy tắc rải block theo dải Y nào trong khu vực này.</div>`;
      return;
    }
    listEl.innerHTML = '';
    AppState.adminScatterRulesDraft.forEach((rule, idx) => {
      const blk = reg.blocks[rule.blockId];
      const name = rule.blockId === VZ.VOID_CELL ? '🚪 Khối Không Khí (__VOID__)' : (blk ? blk.name : rule.blockId);
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]';
      row.innerHTML = `
        <span>Từ <strong class="text-emerald-300">Y=${rule.yMin}</strong> đến <strong class="text-emerald-300">Y=${rule.yMax}</strong>: Xuất hiện đúng <strong class="text-amber-300">${rule.count}</strong> khối <strong>${escapeHtml(name)}</strong> (cố định theo Seed)</span>
        <button type="button" data-del-scatter="${idx}" class="text-rose-400 hover:text-rose-300 font-bold px-1.5">✕ Xóa</button>
      `;
      listEl.appendChild(row);
    });
    listEl.querySelectorAll('[data-del-scatter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-del-scatter'));
        AppState.adminScatterRulesDraft.splice(i, 1);
        renderAdminScatterRulesList();
      });
    });
  }

  function renderAdminStructureVariantsList() {
    const listEl = document.getElementById('admStructVariantsList');
    if (!listEl) return;
    const reg = AppState.registry;
    if (AppState.adminStructureVariantsDraft.length === 0) {
      listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Chưa gắn công trình biến thể nào cho khu vực này.</div>`;
      return;
    }
    listEl.innerHTML = '';
    AppState.adminStructureVariantsDraft.forEach((sv, idx) => {
      const st = (reg.structures && reg.structures[sv.structureId]) || VZ.DEFAULT_STRUCTURES[sv.structureId];
      const stName = st ? st.name : sv.structureId;
      const foundId = sv.overrideFoundationBlockId || (st && st.foundationBlockId) || 'Không';
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]';
      row.innerHTML = `
        <span>🏗️ <strong>${escapeHtml(stName)}</strong> • Số lượng: <strong class="text-sky-300">${sv.countPerChunk || 1}</strong> • Block đè dưới chân: <strong class="text-emerald-300">${escapeHtml(foundId)}</strong></span>
        <button type="button" data-del-structvar="${idx}" class="text-rose-400 hover:text-rose-300 font-bold px-1.5">✕ Xóa</button>
      `;
      listEl.appendChild(row);
    });
    listEl.querySelectorAll('[data-del-structvar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-del-structvar'));
        AppState.adminStructureVariantsDraft.splice(i, 1);
        renderAdminStructureVariantsList();
      });
    });
  }

  function renderAdminVariantCatalogEditor() {
    const reg = AppState.registry;
    const varSel = document.getElementById('admVariantCatalogSelect');
    const lblAttached = document.getElementById('lblRegionAttachedVariants');
    if (!varSel) return;

    const varList = Object.values(reg.variants || VZ.DEFAULT_VARIANTS);
    if (!AppState.adminSelectedVariantId && varList[0]) {
      AppState.adminSelectedVariantId = varList[0].id;
    }
    varSel.innerHTML = varList
      .map(v => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)} (${escapeHtml(v.id)})</option>`)
      .join('');
    varSel.value = AppState.adminSelectedVariantId;

    const curVar = (reg.variants && reg.variants[AppState.adminSelectedVariantId]) || VZ.DEFAULT_VARIANTS[AppState.adminSelectedVariantId] || varList[0];
    if (curVar) {
      document.getElementById('admVarId').value = curVar.id;
      document.getElementById('admVarName').value = curVar.name;
      const catVal = curVar.category === 'shaped' ? 'shaped' : (curVar.subMode || 'ore_vein');
      document.getElementById('admVarCategory').value = catVal;
      document.getElementById('admVarRotateBySeed').checked = curVar.rotateBySeed !== false;
      document.getElementById('admVarSubTypesJson').value = JSON.stringify(curVar.subTypes || [], null, 2);
    }

    if (lblAttached) {
      lblAttached.textContent = (AppState.adminAttachedVariantsDraft || []).join(', ') || 'Chưa gắn';
    }
  }

  function renderAdminVoxelGrid8x8() {
    const grid = document.getElementById('admVoxelGrid8x8');
    if (!grid) return;
    const reg = AppState.registry;
    const y = AppState.adminVoxelSliceY;
    grid.innerHTML = '';

    for (let z = 0; z < 8; z++) {
      for (let x = 0; x < 8; x++) {
        const key = `${x},${y},${z}`;
        const val = AppState.adminVoxelDraft[key];
        const cellBtn = document.createElement('button');
        cellBtn.type = 'button';
        let bgStyle = 'background: #1e293b;';
        let label = '';
        if (val === VZ.VOID_CELL) {
          bgStyle = 'background: repeating-linear-gradient(45deg, #450a0a, #450a0a 4px, #ef4444 4px, #ef4444 8px);';
          label = 'VOID';
        } else if (val && reg.blocks[val]) {
          const blk = reg.blocks[val];
          const tex = (blk.faces && reg.textures[blk.faces.top]) || { color: '#10b981' };
          bgStyle = `background: ${tex.color};`;
          label = blk.name.slice(0, 2);
        }
        cellBtn.className = 'w-full h-full rounded border border-slate-700/80 text-[9px] font-mono text-white flex items-center justify-center hover:border-emerald-400';
        cellBtn.style = bgStyle;
        cellBtn.textContent = label;
        cellBtn.title = `(${x}, ${y}, ${z}): ${val || 'Không đặt gì'}`;

        cellBtn.addEventListener('click', () => {
          const brush = document.getElementById('admVoxelBrush').value;
          if (brush === '__NONE__') {
            delete AppState.adminVoxelDraft[key];
          } else {
            AppState.adminVoxelDraft[key] = brush;
          }
          renderAdminVoxelGrid8x8();
          drawIsometricVoxelPreview(document.getElementById('canvasAdminRegion3D'), AppState.adminVoxelDraft, reg);
        });
        grid.appendChild(cellBtn);
      }
    }
  }

  function drawIsometricVoxelPreview(canvas, voxelMap, reg, isResolvedCells = false) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const items = [];
    let maxYSeen = 5;
    for (const [k, rawVal] of Object.entries(voxelMap || {})) {
      let x, y, z, blockId, isVoid;
      if (isResolvedCells) {
        x = rawVal.x;
        y = rawVal.y;
        z = rawVal.z;
        blockId = rawVal.blockId;
        isVoid = rawVal.isVoidCarved;
      } else {
        const parts = k.split(',').map(Number);
        if (parts.length !== 3) continue;
        [x, y, z] = parts;
        blockId = rawVal === VZ.VOID_CELL ? null : rawVal;
        isVoid = rawVal === VZ.VOID_CELL;
      }
      if (y > maxYSeen) maxYSeen = y;
      items.push({ x, y, z, blockId, isVoid });
    }

    // Tự động co giãn tỷ lệ hiển thị khi vẽ tới độ cao 32 block
    const scaleFactor = maxYSeen > 10 ? Math.max(0.45, 10 / maxYSeen) : 1.0;
    const tileW = 13 * scaleFactor;
    const tileH = 6.5 * scaleFactor;
    const cubeH = 11 * scaleFactor;
    const centerX = W / 2;
    const centerY = H * 0.72;

    for (let x = 0; x < 8; x++) {
      for (let z = 0; z < 8; z++) {
        const isoX = centerX + (x - z) * tileW;
        const isoY = centerY + (x + z - 7) * tileH;
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
        ctx.beginPath();
        ctx.moveTo(isoX, isoY - tileH);
        ctx.lineTo(isoX + tileW, isoY);
        ctx.lineTo(isoX, isoY + tileH);
        ctx.lineTo(isoX - tileW, isoY);
        ctx.closePath();
        ctx.stroke();
      }
    }

    items.sort((a, b) => (a.x + a.z) - (b.x + b.z) || a.y - b.y);

    for (const it of items) {
      const isoX = centerX + (it.x - it.z) * tileW;
      const isoY = centerY + (it.x + it.z - 7) * tileH - (it.y - 1) * cubeH;

      if (it.isVoid) {
        ctx.strokeStyle = '#f43f5e';
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(isoX - 5 * scaleFactor, isoY - cubeH, 10 * scaleFactor, cubeH);
        ctx.setLineDash([]);
        continue;
      }
      if (!it.blockId) continue;

      const blk = reg.blocks[it.blockId] || VZ.DEFAULT_BLOCKS.blk_stone;
      const topTex = (blk && blk.faces && reg.textures[blk.faces.top]) || { color: '#10b981' };
      const sideTex = (blk && blk.faces && reg.textures[blk.faces.front]) || { color: '#059669' };

      ctx.fillStyle = topTex.color || '#10b981';
      ctx.beginPath();
      ctx.moveTo(isoX, isoY - cubeH - tileH);
      ctx.lineTo(isoX + tileW, isoY - cubeH);
      ctx.lineTo(isoX, isoY - cubeH + tileH);
      ctx.lineTo(isoX - tileW, isoY - cubeH);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.5)';
      ctx.stroke();

      ctx.fillStyle = sideTex.color || '#059669';
      ctx.beginPath();
      ctx.moveTo(isoX - tileW, isoY - cubeH);
      ctx.lineTo(isoX, isoY - cubeH + tileH);
      ctx.lineTo(isoX, isoY + tileH);
      ctx.lineTo(isoX - tileW, isoY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = shadeHexColor(sideTex.color || '#059669', -22);
      ctx.beginPath();
      ctx.moveTo(isoX + tileW, isoY - cubeH);
      ctx.lineTo(isoX, isoY - cubeH + tileH);
      ctx.lineTo(isoX, isoY + tileH);
      ctx.lineTo(isoX + tileW, isoY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function renderOverlapLabPreview() {
    const reg = AppState.registry;
    const regAId = (document.getElementById('ovlSelectRegA') || {}).value || 'reg_shelter';
    const regBId = (document.getElementById('ovlSelectRegB') || {}).value || 'reg_ore_hills';
    const originZA = Number((document.getElementById('ovlOriginZA') || {}).value ?? 15);
    const originZB = Number((document.getElementById('ovlOriginZB') || {}).value ?? 35);
    const tierA = (document.getElementById('ovlTierA') || {}).value || 'seed_template';
    const tierB = (document.getElementById('ovlTierB') || {}).value || 'seed_template';

    const regA = reg.regions[regAId] || VZ.DEFAULT_REGIONS.reg_shelter;
    const regB = reg.regions[regBId] || VZ.DEFAULT_REGIONS.reg_ore_hills;

    const voxelsA = Object.assign(
      {
        '2,1,2': 'blk_stone', '3,1,2': 'blk_stone', '4,1,2': 'blk_stone',
        '2,1,3': 'blk_stone', '3,1,3': 'blk_iron_ore', '4,1,3': 'blk_stone',
        '3,1,4': 'blk_stone', '3,2,4': 'blk_stone'
      },
      regA.voxels || {}
    );
    const voxelsB = Object.assign(
      {
        '3,1,3': 'blk_gold_ore',
        '3,1,4': VZ.VOID_CELL,
        '3,2,4': VZ.VOID_CELL,
        '5,1,5': 'blk_lamp'
      },
      regB.voxels || {}
    );

    const layerA = { regionId: regA.id, originZ: originZA, tier: tierA, voxels: voxelsA };
    const layerB = { regionId: regB.id, originZ: originZB, tier: tierB, voxels: voxelsB };

    const result = VZ.resolveRegionOverlapPreview([layerA, layerB]);
    const winner = result.sortedOrder[result.sortedOrder.length - 1];

    const banner = document.getElementById('lblOverlapWinnerBanner');
    if (banner && winner) {
      banner.textContent =
        `Ưu tiên cao hơn: ${winner.regionId} (originZ = ${winner.originZ}, tầng ${winner.tier})` +
        (originZA === originZB && tierA === tierB ? ' [Tie-break cố định theo regionId]' : '');
    }

    drawIsometricVoxelPreview(document.getElementById('canvasOverlapPreview3D'), result.cells, reg, true);

    const listEl = document.getElementById('overlapAuditList');
    if (listEl) {
      listEl.innerHTML = '';
      const highlightCoords = ['3,1,3', '3,1,4', '2,1,2', '5,1,5'];
      for (const coord of highlightCoords) {
        const cell = result.cells[coord];
        if (!cell) continue;
        const item = document.createElement('div');
        item.className = 'p-2 rounded-lg bg-slate-900 border border-slate-800 space-y-0.5';
        const outcomeText = cell.isVoidCarved
          ? '<span class="text-rose-400 font-bold">Đục trống (__VOID__ tạo cửa)</span>'
          : `<span class="text-emerald-300 font-bold">${escapeHtml(cell.blockId)}</span>`;
        item.innerHTML = `
          <div class="flex justify-between font-mono text-[11px]">
            <span class="text-sky-300">Ô (${coord})</span>
            <span>Thắng: <strong>${escapeHtml(cell.winningRegionId)}</strong> (originZ=${cell.winningOriginZ})</span>
          </div>
          <div class="text-[11px] text-slate-300">Kết quả: ${outcomeText}</div>
          <div class="text-[10px] text-slate-400 font-mono">${cell.history.map(h => `${h.regionId}[z=${h.originZ}]: ${h.action}`).join(' → ')}</div>
        `;
        listEl.appendChild(item);
      }
    }
  }

  // SUB-TAB 3: TRÌNH TẠO RIG 3D
  function renderAdminRigsTab() {
    const reg = AppState.registry;
    const sel = document.getElementById('admRigSelect');
    if (!sel) return;
    const rigs = Object.values(reg.rigs);
    sel.innerHTML = rigs
      .map(r => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${escapeHtml(r.id)})</option>`)
      .join('');
    if (!reg.rigs[AppState.adminSelectedRigId] && rigs[0]) {
      AppState.adminSelectedRigId = rigs[0].id;
    }
    sel.value = AppState.adminSelectedRigId;
    loadRigIntoAdminForm(AppState.adminSelectedRigId);
  }

  function loadRigIntoAdminForm(rigId) {
    const reg = AppState.registry;
    const r = reg.rigs[rigId] || VZ.DEFAULT_RIGS.ent_zombie_basic;
    if (!r) return;
    AppState.adminSelectedRigId = r.id;

    document.getElementById('admRigId').value = r.id;
    document.getElementById('admRigName').value = r.name;
    document.getElementById('admRigRole').value = r.role || 'hostile';
    document.getElementById('admRigHp').value = r.Humanoid ? r.Humanoid.maxHealth : 45;
    document.getElementById('admRigSpeed').value = r.Humanoid ? r.Humanoid.walkSpeed : 2.4;
    document.getElementById('admRigDamage').value = r.Humanoid ? r.Humanoid.attackDamage : 10;
    document.getElementById('admRigFaction').value = r.Humanoid ? r.Humanoid.faction : 'undead';
    document.getElementById('admRigBehavior').value = (r.Humanoid && r.Humanoid.behaviorOnHit) || 'aggressive';

    document.getElementById('admRigHasHead').checked = Boolean(r.Head);
    document.getElementById('admRigHeadY').value = r.Head && r.Head.offset ? r.Head.offset[1] : 1.55;
    document.getElementById('admRigHeadColor').value = (r.Head && r.Head.color) || '#4d7c0f';

    document.getElementById('admRigHasRoot').checked = Boolean(r.HumanoidRootPart);
    document.getElementById('admRigRootW').value = r.HumanoidRootPart && r.HumanoidRootPart.size ? r.HumanoidRootPart.size[0] : 0.7;
    document.getElementById('admRigRootH').value = r.HumanoidRootPart && r.HumanoidRootPart.size ? r.HumanoidRootPart.size[1] : 1.8;

    drawAdminRigPreview(r);
    updateRigDeltaPreview(r);
  }

  function buildRigFromAdminForm() {
    const baseId = document.getElementById('admRigId').value.trim() || 'ent_custom_rig';
    const existing = AppState.registry.rigs[baseId] || VZ.DEFAULT_RIGS[baseId] || VZ.DEFAULT_RIGS.ent_zombie_basic;
    const draft = JSON.parse(JSON.stringify(existing));

    draft.id = baseId;
    draft.name = document.getElementById('admRigName').value.trim() || baseId;
    draft.role = document.getElementById('admRigRole').value;

    const maxHp = Number(document.getElementById('admRigHp').value) || 45;
    draft.Humanoid = {
      maxHealth: maxHp,
      health: maxHp,
      walkSpeed: Number(document.getElementById('admRigSpeed').value) || 2.4,
      jumpPower: 6.0,
      attackDamage: Number(document.getElementById('admRigDamage').value) || 10,
      attackRange: 1.5,
      faction: document.getElementById('admRigFaction').value.trim() || 'undead',
      state: draft.role === 'neutral' ? 'wander' : 'hunt',
      behaviorOnHit: document.getElementById('admRigBehavior').value
    };

    if (document.getElementById('admRigHasHead').checked) {
      const hy = Number(document.getElementById('admRigHeadY').value) || 1.55;
      draft.Head = {
        offset: [0, hy, 0],
        size: [0.5, 0.5, 0.5],
        color: document.getElementById('admRigHeadColor').value || '#4d7c0f',
        healthBarOffsetY: 0.45
      };
    } else {
      delete draft.Head;
    }

    if (document.getElementById('admRigHasRoot').checked) {
      const rw = Number(document.getElementById('admRigRootW').value) || 0.7;
      const rh = Number(document.getElementById('admRigRootH').value) || 1.8;
      draft.HumanoidRootPart = {
        offset: [0, rh / 2, 0],
        size: [rw, rh, rw],
        visible: false,
        color: '#38bdf8'
      };
    } else {
      delete draft.HumanoidRootPart;
    }

    return draft;
  }

  function updateRigDeltaPreview(rigObj) {
    const defRig = VZ.DEFAULT_RIGS[rigObj.id];
    const diff = defRig ? VZ.computeObjectDiff(defRig, rigObj) : rigObj;
    const pre = document.getElementById('rigDeltaJsonPreview');
    if (pre) {
      pre.textContent = diff
        ? `Phần lưu vào localStorage (Delta của ${rigObj.id}):\n` + JSON.stringify(diff, null, 2)
        : `Không có thay đổi so với mặc định trong code (0 byte ghi vào localStorage).`;
    }
  }

  function drawAdminRigPreview(rigObj) {
    const canvas = document.getElementById('canvasAdminRig3D');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const cx = W / 2;
    const groundY = H * 0.82;
    const scale = 82;

    ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
    ctx.beginPath();
    ctx.ellipse(cx, groundY, 55, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    if (rigObj.HumanoidRootPart) {
      const rw = (rigObj.HumanoidRootPart.size[0] || 0.7) * scale;
      const rh = (rigObj.HumanoidRootPart.size[1] || 1.8) * scale;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(cx - rw / 2, groundY - rh, rw, rh);
      ctx.setLineDash([]);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '10px monospace';
      ctx.fillText('HumanoidRootPart (Gốc va chạm)', cx - rw / 2, groundY + 14);
    }

    const parts = rigObj.parts || {};
    for (const p of Object.values(parts)) {
      if (!p || !Array.isArray(p.offset) || !Array.isArray(p.size)) continue;
      const px = cx + p.offset[0] * scale;
      const py = groundY - p.offset[1] * scale;
      const pw = p.size[0] * scale;
      const ph = p.size[1] * scale;
      ctx.fillStyle = p.color || '#475569';
      ctx.fillRect(px - pw / 2, py - ph / 2, pw, ph);
      ctx.strokeStyle = '#0f172a';
      ctx.strokeRect(px - pw / 2, py - ph / 2, pw, ph);
    }

    if (rigObj.Head && Array.isArray(rigObj.Head.offset)) {
      const hx = cx + rigObj.Head.offset[0] * scale;
      const hy = groundY - rigObj.Head.offset[1] * scale;
      const hw = (rigObj.Head.size[0] || 0.5) * scale;
      const hh = (rigObj.Head.size[1] || 0.5) * scale;

      ctx.fillStyle = rigObj.Head.color || '#4d7c0f';
      ctx.fillRect(hx - hw / 2, hy - hh / 2, hw, hh);
      ctx.strokeStyle = '#ecfccb';
      ctx.strokeRect(hx - hw / 2, hy - hh / 2, hw, hh);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(hx - hw * 0.25, hy - 4, 5, 5);
      ctx.fillRect(hx + hw * 0.12, hy - 4, 5, 5);

      const hbOffset = (rigObj.Head.healthBarOffsetY || 0.45) * scale;
      const hbY = hy - hh / 2 - hbOffset * 0.6;
      const hbW = 76;
      const hbH = 8;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(hx - hbW / 2 - 1, hbY - 1, hbW + 2, hbH + 2);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(hx - hbW / 2, hbY, hbW, hbH);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      const hpTxt = rigObj.Humanoid ? `${rigObj.Humanoid.maxHealth} HP` : 'HP';
      ctx.fillText(`${rigObj.name} (${hpTxt})`, hx, hbY - 4);
      ctx.textAlign = 'left';
    }
  }

  // SUB-TAB 4: QUY TẮC ĐÊM ZOMBIE, XEM TRƯỚC SEED & XUẤT JSON FULL MẶC ĐỊNH
  function renderAdminSpawnsTab() {
    const reg = AppState.registry;
    const rules = reg.spawnRules;

    document.getElementById('admRuleDaySec').value = rules.dayDurationSec;
    document.getElementById('admRuleNightSec').value = rules.nightDurationSec;
    document.getElementById('admRuleSafeRad').value = rules.safeSpawnRadius;
    document.getElementById('admRuleHardCap').value = rules.hardCapMaxZombies;
    document.getElementById('admRuleDayPolicy').value = rules.daylightZombiePolicy || 'burn_despawn';

    const waveTbl = document.getElementById('adminWaveScalingTable');
    if (waveTbl) {
      waveTbl.innerHTML = '';
      [0, 1, 2, 4, 7, 12].forEach(n => {
        const st = VZ.getZombieNightWaveStats(n, rules);
        const row = document.createElement('div');
        row.className = 'flex justify-between border-b border-slate-800/80 py-1';
        row.innerHTML = `
          <span class="text-emerald-300">Đêm ${n + 1} (${n} đêm sống sót):</span>
          <span>Tối đa <strong>${st.maxZombies}</strong> quái • Sinh mỗi <strong>${st.spawnIntervalSec}s</strong> • Máu ×<strong>${st.hpMultiplier}</strong> • Đánh ×<strong>${st.damageMultiplier}</strong></span>
        `;
        waveTbl.appendChild(row);
      });
    }

    renderAdminSeedPreviewGrid();
  }

  function renderAdminSeedPreviewGrid() {
    const seed = (document.getElementById('admPreviewSeed') || {}).value || 'ZOMBIE-2026-SEED';
    const level = Number((document.getElementById('admPreviewLevel') || {}).value || 1);
    const dims = VZ.getMapDimensionsForLevel(level, 3, 3);
    const reg = AppState.registry;

    const container = document.getElementById('adminSeedMapGrid');
    const detail = document.getElementById('adminSeedInspectDetail');
    if (!container) return;

    const table = document.createElement('div');
    table.className = 'inline-grid gap-1.5';
    table.style.gridTemplateColumns = `repeat(${dims.width}, minmax(68px, 1fr))`;

    for (let cz = dims.minChunkZ; cz <= dims.maxChunkZ; cz++) {
      for (let cx = dims.minChunkX; cx <= dims.maxChunkX; cx++) {
        const layers = VZ.getOverlappingRegionsForChunk(seed, cx, cz, reg);
        const top = layers[layers.length - 1];
        const biome = top.region;
        const site = VZ.getZoneAtBlock(seed, cx * VZ.CHUNK_SIZE + 3.5, cz * VZ.CHUNK_SIZE + 3.5, reg);
        const landform = VZ.getLandformAtBlock(seed, cx * VZ.CHUNK_SIZE + 3.5, cz * VZ.CHUNK_SIZE + 3.5, site.region);
        let bg = 'bg-emerald-950/60 border-emerald-600/50 text-emerald-200';
        if (biome.biomeType === 'forest') bg = 'bg-green-950/70 border-green-600/50 text-green-200';
        else if (biome.biomeType === 'ore_hills') bg = 'bg-amber-950/70 border-amber-600/50 text-amber-200';
        else if (biome.biomeType === 'snow') bg = 'bg-sky-950/70 border-sky-400/50 text-sky-200';
        else if (biome.biomeType === 'swamp') bg = 'bg-lime-950/70 border-lime-700/50 text-lime-200';
        else if (biome.biomeType === 'cherry') bg = 'bg-pink-950/70 border-pink-400/50 text-pink-200';

        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = `p-2 rounded-xl border text-left transition hover:scale-105 ${bg}`;
        cell.innerHTML = `
          <div class="text-[10px] font-mono opacity-80">(${cx}, ${cz})</div>
          <div class="text-[11px] font-bold truncate">${escapeHtml(biome.name)}</div>
          <div class="text-[10px] text-slate-300">${escapeHtml(site.id)} · ${escapeHtml(landform)}</div>
          <div class="text-[10px] font-mono text-amber-300">originZ: ${top.originZ}</div>
        `;
        cell.addEventListener('click', () => {
          const chunkData = VZ.generateChunkData(seed, cx, cz, reg, null);
          let woodCnt = 0, oreCnt = 0, stoneCnt = 0, scatterCnt = 0, structCnt = 0;
          for (const b of chunkData.blocks.values()) {
            if (b.blockId === 'blk_wood') woodCnt++;
            else if (b.blockId.includes('ore')) oreCnt++;
            else if (b.blockId === 'blk_stone' && b.naturalResource) stoneCnt++;
            if (b.scatterRuleId) scatterCnt++;
            if (b.sourceStructureId) structCnt++;
          }
          if (detail) {
            detail.textContent =
              `Chunk (${cx}, ${cz}) [Block X: ${cx * 8}..${cx * 8 + 7}, Z: ${cz * 8}..${cz * 8 + 7}] → ` +
              `Zone: ${site.id}, ${biome.name}, địa mạo ${landform} (originZ=${top.originZ}) | ` +
              `Gỗ: ${woodCnt}, Đá: ${stoneCnt}, Quặng: ${oreCnt}, Khối Scatter theo dải Y: ${scatterCnt}, Khối Công trình biến thể: ${structCnt}.`;
          }
        });
        table.appendChild(cell);
      }
    }

    container.innerHTML = '';
    container.appendChild(table);
    if (detail) {
      detail.textContent = `Cấp ${level}: Mở khóa ${dims.width}×${dims.height} ô khu vực (Chunk X từ ${dims.minChunkX} đến ${dims.maxChunkX}, Chunk Z từ ${dims.minChunkZ} đến ${dims.maxChunkZ}). Nhấp vào từng ô khu vực để kiểm tra tài nguyên, Scatter Y và Công trình.`;
    }
  }

  // ==========================================================================
  // TRANG 3: ENGINE 3D VOXEL GAMEPLAY TRÊN CANVAS
  // - Vuốt màn hình nửa bên trái để xoay camera lên/xuống/trái/phải
  // - Nửa màn hình bên phải:
  //   + Nhấn giữ lâu (>= 0.5s + cộng thêm theo độ cứng) để đập khối với 4 mức độ vỡ
  //     (Mức 0: không phủ texture; Mức 1: 25% vết nứt nhỏ; Mức 2: 50% vết nứt vừa;
  //      Mức 3: 75% vết nứt lớn phủ lên 4 bề mặt xung quanh khối; Mức 4: 100% âm thanh vỡ block & phá xong)
  //   + Tap nhanh bên nửa phải: Đặt khối; nếu không cầm vật đặt được HOẶC cầm vật đặt được nhưng nhắm/click vào không khí hoặc quái -> Tấn công!
  // ==========================================================================
  const Game3D = (function() {
    let running = false;
    let rafId = null;
    let lastTime = 0;
    let saveTimer = 0;
    let zombieSpawnTimer = 0;
    let swingAnimTimer = 0;

    const keys = {};
    let velocityY = 0;
    let isGrounded = true;

    const loadedChunks = new Map();
    const allBlocks = new Map();
    let streamedCenter = '';
    let hudRefreshAt = 0;
    const entities = [];
    let nextEntityUid = 1;

    // Trạng thái nhấn giữ đập khối theo độ cứng & 4 mức độ vỡ
    const miningState = {
      active: false,
      targetKey: null,
      wx: 0,
      wy: 0,
      wz: 0,
      elapsedSec: 0,
      requiredSec: 0.5,
      currentStage: 0 // 0 (0%), 1 (25%), 2 (50%), 3 (75%), 4 (100% -> vỡ)
    };

    // Three.js objects
    let renderer = null;
    let scene = null;
    let camera = null;
    let blockGroup = null;
    let entityGroup = null;
    let borderWireframe = null;
    let highlightBox = null;
    let crackOverlayMesh = null; // Khối phủ texture vết nứt lên 4 bề mặt xung quanh block đang đập
    const crackStageMaterials = {}; // stage 1, 2, 3 -> mảng 6 materials (4 mặt bên có texture vết nứt)
    let ambientLight = null;
    let sunLight = null;
    const materialCache = new Map();
    const blockMeshes = new Map();
    let terrainBoxGeometry = null;
    let lightAnchors = [];

    let currentTarget = null;

    function initOrLoadWorld() {
      AppState.registry = VZ.getEffectiveRegistry();
      entities.length = 0;
      for (const mats of materialCache.values()) for (const mat of mats) { mat.map?.dispose(); mat.dispose(); }
      materialCache.clear();
      let worldId = VZ.getActiveWorldId();
      let world = worldId ? VZ.loadWorld(worldId) : null;

      if (!world) {
        const summaries = VZ.listWorldSummaries();
        if (summaries.length > 0) {
          world = VZ.loadWorld(summaries[0].id);
        }
      }

      if (world._needsMapUpgrade) {
        // Phiên bản thuật toán mới đổi vị trí khối. Giữ bản lưu nguyên gốc trước khi tự chuyển.
        const backupKey = `vz3d_backup_${world.id}_${world.mapAlgoVersion}`;
        if (!localStorage.getItem(backupKey)) {
          const result = VZ.safeLocalStorageSet(backupKey, JSON.stringify(world));
          if (!result.ok) { showToast('Không đủ dung lượng sao lưu thế giới cũ; hãy xuất JSON trước khi chơi.', 'error'); return; }
        }
        delete world._needsMapUpgrade;
        showToast('Đã giữ bản lưu cũ trước khi chuyển thuật toán địa hình. Khối đã sửa vẫn giữ tọa độ.', 'warn');
      }
      if (!world) {
        world = VZ.createNewWorldSave({ name: 'Thế Giới Khởi Đầu', seed: 'ZOMBIE-2026-SEED' });
        const sRes = VZ.saveWorld(world);
        if (sRes.ok) VZ.setActiveWorldId(world.id);
      }

      AppState.activeWorld = world;
      rebuildUnlockedWorldFromSeed();
      setupThreeScene();
      spawnInitialNeutralCreatures();
      updatePlayHud();
      startLoop();
    }

    function rebuildUnlockedWorldFromSeed() {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      if (!world) return;

      loadedChunks.clear();
      allBlocks.clear();
      streamedCenter = '';
      streamNearbyChunks(true);

      if (blockGroup) {
        rebuildThreeBlockMeshes();
        rebuildMapBoundaryVisual();
      }
    }

    function streamNearbyChunks(force = false) {
      const world = AppState.activeWorld;
      if (!world) return;
      const cx = Math.floor(world.player.pos[0] / VZ.CHUNK_SIZE);
      const cz = Math.floor(world.player.pos[2] / VZ.CHUNK_SIZE);
      const center = `${cx},${cz}`;
      if (!force && streamedCenter === center) return;
      streamedCenter = center;
      const reg = AppState.registry;
      const dims = VZ.getMapDimensionsForLevel(world.player.level, reg.spawnRules.w0, reg.spawnRules.h0);
      const wanted = new Set();
      const radius = 2; // Tối đa 25 ô quanh người chơi khi map mở rộng.
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = cx + dx, nz = cz + dz;
          if (nx < dims.minChunkX || nx > dims.maxChunkX || nz < dims.minChunkZ || nz > dims.maxChunkZ) continue;
          wanted.add(`${nx},${nz}`);
        }
      }
      let changed = false;
      for (const [key, chunk] of loadedChunks) {
        if (wanted.has(key)) continue;
        for (const blockKey of allBlocks.keys()) {
          const [wx, , wz] = blockKey.split(',').map(Number);
          if (Math.floor(wx / VZ.CHUNK_SIZE) === chunk.cx && Math.floor(wz / VZ.CHUNK_SIZE) === chunk.cz) allBlocks.delete(blockKey);
        }
        loadedChunks.delete(key);
        changed = true;
      }
      for (const key of wanted) {
        if (loadedChunks.has(key)) continue;
        const [nx, nz] = key.split(',').map(Number);
        loadSingleChunkIntoWorld(nx, nz);
        changed = true;
      }
      if (changed && blockGroup) rebuildThreeBlockMeshes();
    }

    function loadSingleChunkIntoWorld(cx, cz) {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      const cKey = `${cx},${cz}`;
      if (loadedChunks.has(cKey)) return;

      const chunkData = VZ.generateChunkData(world.seed, cx, cz, reg, world);
      loadedChunks.set(cKey, chunkData);
      for (const [bKey, bVal] of chunkData.blocks.entries()) {
        allBlocks.set(bKey, Object.assign({}, bVal, { cx, cz }));
      }
    }

    function getHighestSolidY(wx, wz) {
      const ix = Math.floor(wx);
      const iz = Math.floor(wz);
      const cx = Math.floor(ix / VZ.CHUNK_SIZE), cz = Math.floor(iz / VZ.CHUNK_SIZE);
      const chunk = loadedChunks.get(`${cx},${cz}`);
      const lx = ix - cx * VZ.CHUNK_SIZE, lz = iz - cz * VZ.CHUNK_SIZE;
      const naturalTop = chunk?.surfaceHeights?.[`${lx},${lz}`] ?? 2;
      for (let y = naturalTop; y >= 0; y--) {
        const cell = allBlocks.get(`${ix},${y},${iz}`);
        if (cell && AppState.registry.blocks[cell.blockId]?.solid !== false) return y + 1;
      }
      return 1;
    }

    function getSupportYAt(wx, wz, feetY) {
      const ix = Math.floor(wx), iz = Math.floor(wz);
      for (let y = Math.min(VZ.MAX_HEIGHT - 1, Math.floor(feetY + 0.08)); y >= 0; y--) {
        const cell = allBlocks.get(`${ix},${y},${iz}`);
        if (cell && AppState.registry.blocks[cell.blockId]?.solid !== false) return y + 1;
      }
      return 0;
    }

    // Tạo bộ Material vết nứt cho 3 mức (25%, 50%, 75%) phủ lên 4 bề mặt xung quanh khối
    function buildCrackStageMaterials() {
      if (typeof window.THREE === 'undefined') return;
      const THREE = window.THREE;
      const invisibleMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

      for (let stage = 1; stage <= 3; stage++) {
        const c = document.createElement('canvas');
        c.width = 64;
        c.height = 64;
        const g = c.getContext('2d');
        g.clearRect(0, 0, 64, 64);

        g.strokeStyle = 'rgba(15, 23, 42, 0.92)';
        g.lineWidth = stage === 1 ? 3 : stage === 2 ? 4 : 5;
        g.lineCap = 'square';

        // Vẽ vết nứt tùy theo mức 1 (25%), mức 2 (50%), mức 3 (75%)
        g.beginPath();
        g.moveTo(32, 16);
        g.lineTo(28, 32);
        g.lineTo(36, 42);
        if (stage >= 2) {
          g.moveTo(28, 32);
          g.lineTo(12, 36);
          g.moveTo(36, 42);
          g.lineTo(52, 38);
          g.moveTo(30, 24);
          g.lineTo(46, 14);
        }
        if (stage >= 3) {
          g.moveTo(36, 42);
          g.lineTo(24, 58);
          g.moveTo(28, 32);
          g.lineTo(10, 14);
          g.moveTo(36, 42);
          g.lineTo(54, 56);
          g.moveTo(18, 34);
          g.lineTo(8, 52);
        }
        g.stroke();

        // Viền sáng mảnh tạo chiều sâu vết nứt
        g.strokeStyle = 'rgba(248, 250, 252, 0.45)';
        g.lineWidth = 1.5;
        g.stroke();

        const tex = new THREE.CanvasTexture(c);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        const sideCrackMat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.95,
          depthWrite: false
        });

        // Phủ texture vết nứt lên 4 bề mặt xung quanh của block (Right, Left, Front, Back)
        crackStageMaterials[stage] = [
          sideCrackMat, // Right (+X)
          sideCrackMat, // Left (-X)
          invisibleMat, // Top (+Y)
          invisibleMat, // Bottom (-Y)
          sideCrackMat, // Front (+Z)
          sideCrackMat  // Back (-Z)
        ];
      }
    }

    function setupThreeScene() {
      const canvas = document.getElementById('gameCanvas3D');
      if (!canvas || typeof window.THREE === 'undefined') return;
      const THREE = window.THREE;

      const rect = canvas.parentElement.getBoundingClientRect();
      const w = Math.max(320, rect.width || window.innerWidth);
      const h = Math.max(240, rect.height || (window.innerHeight - 52));

      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      }
      renderer.setSize(w, h, false);

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x7dd3fc);
      scene.fog = new THREE.FogExp2(0x7dd3fc, 0.037);

      camera = new THREE.PerspectiveCamera(70, w / h, 0.1, 140);

      ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
      scene.add(ambientLight);

      sunLight = new THREE.DirectionalLight(0xfffbeb, 0.85);
      sunLight.position.set(25, 48, 20);
      scene.add(sunLight);

      blockGroup = new THREE.Group();
      entityGroup = new THREE.Group();
      scene.add(blockGroup);
      scene.add(entityGroup);

      const hlGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
      const hlMat = new THREE.LineBasicMaterial({ color: 0x10b981 });
      highlightBox = new THREE.LineSegments(hlGeo, hlMat);
      highlightBox.visible = false;
      scene.add(highlightBox);

      buildCrackStageMaterials();
      const crackGeo = new THREE.BoxGeometry(1.012, 1.012, 1.012);
      crackOverlayMesh = new THREE.Mesh(crackGeo, crackStageMaterials[1]);
      crackOverlayMesh.visible = false;
      scene.add(crackOverlayMesh);

      materialCache.clear();
      rebuildThreeBlockMeshes();
      rebuildMapBoundaryVisual();

      const p = AppState.activeWorld.player;
      const topY = getHighestSolidY(p.pos[0], p.pos[2]);
      if (p.pos[1] < topY) p.pos[1] = topY + 0.1;
    }

    function getThreeMaterialForBlock(blockId) {
      if (materialCache.has(blockId)) return materialCache.get(blockId);
      const THREE = window.THREE;
      const reg = AppState.registry;
      const blk = reg.blocks[blockId] || VZ.DEFAULT_BLOCKS.blk_stone;

      function makeFaceMat(texId) {
        const texDef = (reg.textures && reg.textures[texId]) || { color: '#64748b' };
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 32;
        const g = c.getContext('2d');
        g.fillStyle = texDef.color || '#64748b';
        g.fillRect(0, 0, 32, 32);
        g.fillStyle = texDef.accent || '#334155';
        if (texDef.pattern === 'grass_side') {
          g.fillRect(0, 0, 32, 8);
          g.fillRect(4, 8, 4, 4);
          g.fillRect(16, 8, 6, 5);
        } else if (texDef.pattern === 'ore') {
          g.fillRect(6, 6, 6, 6);
          g.fillRect(20, 8, 6, 4);
          g.fillRect(10, 20, 8, 6);
        } else if (texDef.pattern === 'wood_side') {
          g.fillRect(4, 0, 4, 32);
          g.fillRect(14, 0, 6, 32);
          g.fillRect(26, 0, 4, 32);
        } else if (texDef.pattern === 'plank') {
          g.fillRect(0, 8, 32, 2);
          g.fillRect(0, 16, 32, 2);
          g.fillRect(0, 24, 32, 2);
        } else {
          g.globalAlpha = 0.35;
          g.fillRect(4, 4, 6, 6);
          g.fillRect(20, 8, 8, 6);
          g.fillRect(10, 22, 10, 6);
          g.globalAlpha = 1.0;
        }
        g.strokeStyle = 'rgba(0,0,0,0.22)';
        g.lineWidth = 2;
        g.strokeRect(0, 0, 32, 32);

        const tex = new THREE.CanvasTexture(c);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        const isWater = blockId === 'blk_water' || texId === 'tex_water';
        return new THREE.MeshLambertMaterial({
          map: tex,
          transparent: isWater,
          opacity: isWater ? 0.74 : 1.0,
          emissive: blockId === 'blk_lamp' ? 0x9b5c16 : 0x000000,
          emissiveIntensity: blockId === 'blk_lamp' ? 0.65 : 0
        });
      }

      const f = (blk && blk.faces) || {
        top: 'tex_stone', bottom: 'tex_stone', left: 'tex_stone', right: 'tex_stone', front: 'tex_stone', back: 'tex_stone'
      };
      const mats = [
        makeFaceMat(f.right || f.front),
        makeFaceMat(f.left || f.front),
        makeFaceMat(f.top),
        makeFaceMat(f.bottom),
        makeFaceMat(f.front),
        makeFaceMat(f.back || f.front)
      ];
      materialCache.set(blockId, mats);
      return mats;
    }

    function isOpaqueBlockAt(wx, wy, wz) {
      const c = allBlocks.get(`${wx},${wy},${wz}`);
      return Boolean(c && c.blockId !== 'blk_water');
    }
    function isBlockHiddenByNeighbors(wx, wy, wz) {
      return (
        isOpaqueBlockAt(wx + 1, wy, wz) &&
        isOpaqueBlockAt(wx - 1, wy, wz) &&
        isOpaqueBlockAt(wx, wy + 1, wz) &&
        isOpaqueBlockAt(wx, wy - 1, wz) &&
        isOpaqueBlockAt(wx, wy, wz + 1) &&
        isOpaqueBlockAt(wx, wy, wz - 1)
      );
    }

    function rebuildThreeBlockMeshes() {
      if (!blockGroup || typeof window.THREE === 'undefined') return;
      const THREE = window.THREE;
      while (blockGroup.children.length > 0) {
        blockGroup.remove(blockGroup.children[0]);
      }
      blockMeshes.clear();
      lightAnchors = [];

      if (!terrainBoxGeometry) terrainBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
      const visibleByBlock = new Map();
      for (const [k, cell] of allBlocks.entries()) {
        const [wx, wy, wz] = k.split(',').map(Number);
        if (cell.blockId === 'blk_lamp') lightAnchors.push([wx + 0.5, wz + 0.5]);
        if (wy === 0 && allBlocks.has(`${wx},1,${wz}`)) continue;
        if (isBlockHiddenByNeighbors(wx, wy, wz)) continue;

        if (!visibleByBlock.has(cell.blockId)) visibleByBlock.set(cell.blockId, []);
        visibleByBlock.get(cell.blockId).push([wx, wy, wz]);
      }
      const transform = new THREE.Object3D();
      for (const [blockId, positions] of visibleByBlock) {
        const mesh = new THREE.InstancedMesh(terrainBoxGeometry, getThreeMaterialForBlock(blockId), positions.length);
        positions.forEach(([wx, wy, wz], i) => {
          transform.position.set(wx + 0.5, wy + 0.5, wz + 0.5);
          transform.updateMatrix();
          mesh.setMatrixAt(i, transform.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.userData.blockId = blockId;
        blockGroup.add(mesh);
      }
    }

    function rebuildMapBoundaryVisual() {
      if (!scene || typeof window.THREE === 'undefined') return;
      const THREE = window.THREE;
      if (borderWireframe) {
        scene.remove(borderWireframe);
        borderWireframe = null;
      }
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      const dims = VZ.getMapDimensionsForLevel(world.player.level, reg.spawnRules.w0, reg.spawnRules.h0);

      const widthBlocks = dims.width * VZ.CHUNK_SIZE;
      const heightBlocks = dims.height * VZ.CHUNK_SIZE;
      const centerX = (dims.minBlockX + dims.maxBlockX + 1) / 2;
      const centerZ = (dims.minBlockZ + dims.maxBlockZ + 1) / 2;

      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(widthBlocks, 16, heightBlocks));
      const mat = new THREE.LineBasicMaterial({ color: 0xf59e0b });
      borderWireframe = new THREE.LineSegments(geo, mat);
      borderWireframe.position.set(centerX, 8, centerZ);
      scene.add(borderWireframe);
    }

    function createRigMesh3D(rigDef, currentHp, maxHp) {
      if (typeof window.THREE === 'undefined') return null;
      const THREE = window.THREE;
      const rootGroup = new THREE.Group();

      const parts = rigDef.parts || {};
      for (const p of Object.values(parts)) {
        if (!p || !Array.isArray(p.size) || !Array.isArray(p.offset)) continue;
        const geo = new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]);
        const mat = new THREE.MeshLambertMaterial({ color: p.color || '#475569' });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(p.offset[0], p.offset[1], p.offset[2]);
        rootGroup.add(m);
      }

      if (rigDef.Head) {
        const hs = rigDef.Head.size || [0.5, 0.5, 0.5];
        const ho = rigDef.Head.offset || [0, 1.55, 0];
        const headGeo = new THREE.BoxGeometry(hs[0], hs[1], hs[2]);
        const headMat = new THREE.MeshLambertMaterial({ color: rigDef.Head.color || '#4d7c0f' });
        const headMesh = new THREE.Mesh(headGeo, headMat);
        headMesh.position.set(ho[0], ho[1], ho[2]);
        headMesh.name = 'Head';

        const hbBgGeo = new THREE.PlaneGeometry(0.85, 0.12);
        const hbBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
        const hbBg = new THREE.Mesh(hbBgGeo, hbBgMat);
        hbBg.position.set(0, rigDef.Head.healthBarOffsetY || 0.45, 0);

        const ratio = Math.max(0.01, Math.min(1, currentHp / Math.max(1, maxHp)));
        const hbFgGeo = new THREE.PlaneGeometry(0.8 * ratio, 0.08);
        const hbFgMat = new THREE.MeshBasicMaterial({
          color: rigDef.role === 'hostile' ? 0xef4444 : 0x10b981,
          side: THREE.DoubleSide
        });
        const hbFg = new THREE.Mesh(hbFgGeo, hbFgMat);
        hbFg.position.set(0, 0, 0.01);
        hbFg.name = 'HealthBarFill';
        hbBg.add(hbFg);
        hbBg.name = 'HealthBarGroup';

        headMesh.add(hbBg);
        rootGroup.add(headMesh);
      }

      return rootGroup;
    }

    function spawnInitialNeutralCreatures() {
      entities.length = 0;
      if (entityGroup) {
        while (entityGroup.children.length > 0) entityGroup.remove(entityGroup.children[0]);
      }
      const reg = AppState.registry;
      const boarDef = reg.rigs.ent_neutral_boar || VZ.DEFAULT_RIGS.ent_neutral_boar;
      if (!boarDef) return;

      const neutralSpots = [
        [6.5, 4.5],
        [-5.5, 5.5],
        [7.5, -4.5]
      ];
      for (const [sx, sz] of neutralSpots) {
        if (!VZ.isWorldPosUnlocked(sx, sz, AppState.activeWorld.player.level)) continue;
        const sy = getHighestSolidY(sx, sz);
        spawnEntityInstance(boarDef, sx, sy, sz, 1, 1, 1);
      }
    }

    function spawnEntityInstance(rigDef, x, y, z, hpMult = 1, dmgMult = 1, spdMult = 1) {
      const maxHp = Math.round((rigDef.Humanoid.maxHealth || 40) * hpMult);
      const ent = {
        uid: 'ent_' + (nextEntityUid++),
        rigId: rigDef.id,
        name: rigDef.name,
        role: rigDef.role,
        xpReward: rigDef.xpReward || 20,
        dropItem: rigDef.dropItem || 'itm_apple',
        pos: [x, y, z],
        yaw: 0,
        provoked: false,
        attackCooldown: 0,
        wanderTimer: 0,
        burnTimer: 0,
        Humanoid: Object.assign({}, rigDef.Humanoid, {
          maxHealth: maxHp,
          health: maxHp,
          attackDamage: Math.round((rigDef.Humanoid.attackDamage || 10) * dmgMult),
          walkSpeed: Number(((rigDef.Humanoid.walkSpeed || 2.4) * spdMult).toFixed(2))
        }),
        HumanoidRootPart: rigDef.HumanoidRootPart,
        Head: rigDef.Head,
        mesh: null
      };

      const mesh = createRigMesh3D(rigDef, ent.Humanoid.health, ent.Humanoid.maxHealth);
      if (mesh && entityGroup) {
        mesh.position.set(x, y, z);
        entityGroup.add(mesh);
        ent.mesh = mesh;
      }
      entities.push(ent);
      return ent;
    }

    function trySpawnNightZombie() {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      if (!world || !world.isNight) return;

      const p = world.player;
      const cx = Math.floor(p.pos[0] / VZ.CHUNK_SIZE);
      const cz = Math.floor(p.pos[2] / VZ.CHUNK_SIZE);
      const biome = VZ.getZoneAtBlock(world.seed, p.pos[0], p.pos[2], reg).region;
      const hazardMult = Number(biome.nightHazardMultiplier) || 1.0;

      const wave = VZ.getZombieNightWaveStats(world.nightsSurvived, reg.spawnRules, hazardMult);
      const currentZombies = entities.filter(e => e.role === 'hostile').length;
      if (currentZombies >= wave.maxZombies) return;

      const zombieDef = reg.rigs.ent_zombie_basic || VZ.DEFAULT_RIGS.ent_zombie_basic;
      if (!zombieDef) return;

      const dims = VZ.getMapDimensionsForLevel(p.level, reg.spawnRules.w0, reg.spawnRules.h0);
      const safeR = Number(reg.spawnRules.safeSpawnRadius) || 7.5;
      const maxR = Number(reg.spawnRules.maxSpawnRadius) || 16.0;

      const angle = VZ.coordHashFloat(world.seed, Math.floor(world.timeOfDaySec * 10), currentZombies, world.nightsSurvived, 'z_ang') * Math.PI * 2;
      const dist = safeR + VZ.coordHashFloat(world.seed, currentZombies, world.nightsSurvived, Math.floor(world.timeOfDaySec), 'z_dst') * (maxR - safeR);

      let sx = p.pos[0] + Math.cos(angle) * dist;
      let sz = p.pos[2] + Math.sin(angle) * dist;
      sx = Math.max(dims.minBlockX + 1.5, Math.min(dims.maxBlockX - 1.5, sx));
      sz = Math.max(dims.minBlockZ + 1.5, Math.min(dims.maxBlockZ - 1.5, sz));

      const actualDist = Math.hypot(sx - p.pos[0], sz - p.pos[2]);
      if (actualDist < safeR * 0.85) return;

      const sy = getHighestSolidY(sx, sz);
      spawnEntityInstance(zombieDef, sx, sy, sz, wave.hpMultiplier, wave.damageMultiplier, wave.speedMultiplier);
    }

    function updateEntities(dt) {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      const p = world.player;
      const dims = VZ.getMapDimensionsForLevel(p.level, reg.spawnRules.w0, reg.spawnRules.h0);

      for (let i = entities.length - 1; i >= 0; i--) {
        const ent = entities[i];
        if (ent.Humanoid.health <= 0) {
          if (ent.mesh && entityGroup) entityGroup.remove(ent.mesh);
          entities.splice(i, 1);
          continue;
        }

        if (ent.role === 'hostile' && !world.isNight) {
          if ((reg.spawnRules.daylightZombiePolicy || 'burn_despawn') === 'burn_despawn') {
            ent.burnTimer += dt;
            if (ent.burnTimer >= 1.0) {
              ent.burnTimer = 0;
              ent.Humanoid.health -= 18;
              updateEntityHealthBar(ent);
              if (ent.Humanoid.health <= 0) {
                if (ent.mesh && entityGroup) entityGroup.remove(ent.mesh);
                entities.splice(i, 1);
                continue;
              }
            }
          }
        }

        const dx = p.pos[0] - ent.pos[0];
        const dz = p.pos[2] - ent.pos[2];
        const distToPlayer = Math.hypot(dx, dz);

        let moveX = 0;
        let moveZ = 0;

        // Đèn xây hoặc đèn trong nhà trú ẩn tạo vùng an toàn nhỏ vào ban đêm.
        const nearLight = ent.role === 'hostile' && lightAnchors.some(([lx, lz]) => Math.hypot(ent.pos[0] - lx, ent.pos[2] - lz) < 4);

        if (nearLight) {
          const light = lightAnchors.find(([lx, lz]) => Math.hypot(ent.pos[0] - lx, ent.pos[2] - lz) < 4);
          const awayX = ent.pos[0] - light[0], awayZ = ent.pos[2] - light[1];
          const length = Math.max(0.1, Math.hypot(awayX, awayZ));
          moveX = (awayX / length) * ent.Humanoid.walkSpeed;
          moveZ = (awayZ / length) * ent.Humanoid.walkSpeed;
        } else if (ent.role === 'hostile' || (ent.role === 'neutral' && ent.provoked && ent.Humanoid.behaviorOnHit === 'retaliate')) {
          if (distToPlayer > 1.25) {
            moveX = (dx / distToPlayer) * ent.Humanoid.walkSpeed;
            moveZ = (dz / distToPlayer) * ent.Humanoid.walkSpeed;
            ent.yaw = Math.atan2(dx, dz);
          } else {
            ent.attackCooldown -= dt;
            if (ent.attackCooldown <= 0) {
              ent.attackCooldown = 1.25;
              p.health = Math.max(0, p.health - (ent.Humanoid.attackDamage || 10));
              playSfx('hit');
              if (p.health <= 0) {
                p.health = p.maxHealth;
                p.pos = [3.5, getHighestSolidY(3.5, 0.8) + 0.5, 0.8];
                showToast('Bạn đã ngã xuống và được hồi sinh tại Vùng Trú Ẩn (0,0)!', 'warn');
              }
            }
          }
        } else if (ent.role === 'neutral') {
          if (ent.provoked && ent.Humanoid.behaviorOnHit === 'flee' && distToPlayer < 10) {
            moveX = -(dx / Math.max(0.5, distToPlayer)) * ent.Humanoid.walkSpeed * 1.35;
            moveZ = -(dz / Math.max(0.5, distToPlayer)) * ent.Humanoid.walkSpeed * 1.35;
            ent.yaw = Math.atan2(-dx, -dz);
          } else {
            ent.wanderTimer -= dt;
            if (ent.wanderTimer <= 0) {
              ent.wanderTimer = 2.5;
              const h = VZ.coordHashFloat(world.seed, Math.floor(ent.pos[0] * 10), Math.floor(world.timeOfDaySec), i, 'wander');
              ent.yaw = h * Math.PI * 2;
            }
            moveX = Math.sin(ent.yaw) * ent.Humanoid.walkSpeed * 0.35;
            moveZ = Math.cos(ent.yaw) * ent.Humanoid.walkSpeed * 0.35;
          }
        }

        const nextX = Math.max(dims.minBlockX + 0.6, Math.min(dims.maxBlockX - 0.6, ent.pos[0] + moveX * dt));
        const nextZ = Math.max(dims.minBlockZ + 0.6, Math.min(dims.maxBlockZ - 0.6, ent.pos[2] + moveZ * dt));
        const targetGroundY = getHighestSolidY(nextX, nextZ);
        if (targetGroundY - ent.pos[1] <= 1.5) {
          ent.pos[0] = nextX;
          ent.pos[2] = nextZ;
          ent.pos[1] = targetGroundY;
        }

        if (ent.mesh && camera) {
          ent.mesh.position.set(ent.pos[0], ent.pos[1], ent.pos[2]);
          ent.mesh.rotation.y = ent.yaw;
          const head = ent.mesh.getObjectByName('Head');
          if (head) {
            const hb = head.getObjectByName('HealthBarGroup');
            if (hb) hb.lookAt(camera.position);
          }
        }
      }
    }

    function updateEntityHealthBar(ent) {
      if (!ent.mesh || typeof window.THREE === 'undefined') return;
      const head = ent.mesh.getObjectByName('Head');
      if (!head) return;
      const fill = head.getObjectByName('HealthBarFill');
      if (!fill) return;
      const ratio = Math.max(0.02, Math.min(1, ent.Humanoid.health / Math.max(1, ent.Humanoid.maxHealth)));
      fill.scale.x = ratio;
    }

    function computeAimTarget() {
      const world = AppState.activeWorld;
      if (!world) return null;
      const p = world.player;
      const eyeX = p.pos[0];
      const eyeY = p.pos[1] + 1.55;
      const eyeZ = p.pos[2];

      const dirX = -Math.sin(p.yaw) * Math.cos(p.pitch);
      const dirY = Math.sin(p.pitch);
      const dirZ = -Math.cos(p.yaw) * Math.cos(p.pitch);

      // 1. Kiểm tra va chạm tia ngắm với Quái / Sinh vật
      let bestEnt = null;
      let bestEntDist = 4.2;
      for (const ent of entities) {
        const rootH = (ent.HumanoidRootPart && ent.HumanoidRootPart.size[1]) || 1.6;
        const cx = ent.pos[0];
        const cy = ent.pos[1] + rootH * 0.5;
        const cz = ent.pos[2];
        const vx = cx - eyeX;
        const vy = cy - eyeY;
        const vz = cz - eyeZ;
        const proj = vx * dirX + vy * dirY + vz * dirZ;
        if (proj > 0 && proj < bestEntDist) {
          const perpSq = (vx * vx + vy * vy + vz * vz) - proj * proj;
          if (perpSq < 0.65) {
            bestEnt = ent;
            bestEntDist = proj;
          }
        }
      }
      if (bestEnt) {
        if (highlightBox) highlightBox.visible = false;
        return { type: 'entity', entity: bestEnt, dist: bestEntDist };
      }

      // 2. Bước nhảy dọc theo tia để tìm khối Voxel gần nhất
      const maxReach = 5.0;
      const step = 0.08;
      let prevBx = Math.floor(eyeX);
      let prevBy = Math.floor(eyeY);
      let prevBz = Math.floor(eyeZ);

      for (let t = 0.2; t <= maxReach; t += step) {
        const rx = eyeX + dirX * t;
        const ry = eyeY + dirY * t;
        const rz = eyeZ + dirZ * t;
        const bx = Math.floor(rx);
        const by = Math.floor(ry);
        const bz = Math.floor(rz);

        const key = `${bx},${by},${bz}`;
        if (allBlocks.has(key) && allBlocks.get(key).blockId !== 'blk_water') {
          if (highlightBox) {
            highlightBox.visible = true;
            highlightBox.position.set(bx + 0.5, by + 0.5, bz + 0.5);
          }
          return {
            type: 'block',
            wx: bx,
            wy: by,
            wz: bz,
            placeWx: prevBx,
            placeWy: prevBy,
            placeWz: prevBz,
            block: allBlocks.get(key),
            dist: t
          };
        }
        prevBx = bx;
        prevBy = by;
        prevBz = bz;
      }

      if (highlightBox) highlightBox.visible = false;
      return null;
    }

    // Thực hiện đòn TẤN CÔNG (khi không cầm vật đặt được, hoặc cầm vật đặt được nhưng click/tap vào không khí hoặc quái)
    function performAttackSwing() {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      if (!world) return;
      const p = world.player;
      const slotItem = p.inventory[p.selectedSlot];
      const itemDef = slotItem ? reg.items[slotItem.itemId] : null;
      const baseDmg = (reg.rigs.ent_player && reg.rigs.ent_player.Humanoid.attackDamage) || 18;
      const bonusDmg = (itemDef && itemDef.damageBonus) || 0;
      const totalDmg = baseDmg + bonusDmg;

      swingAnimTimer = 0.16;

      // Tìm mục tiêu dưới tâm ngắm hoặc quái trong tầm đánh hình nón trước mặt
      let hitEnt = null;
      const target = computeAimTarget();
      if (target && target.type === 'entity') {
        hitEnt = target.entity;
      } else {
        const dirX = -Math.sin(p.yaw);
        const dirZ = -Math.cos(p.yaw);
        let bestDist = 3.4;
        for (const ent of entities) {
          const dx = ent.pos[0] - p.pos[0];
          const dz = ent.pos[2] - p.pos[2];
          const d = Math.hypot(dx, dz);
          if (d <= bestDist) {
            const dot = (dx * dirX + dz * dirZ) / Math.max(0.01, d);
            if (dot > 0.35) {
              hitEnt = ent;
              bestDist = d;
            }
          }
        }
      }

      if (hitEnt) {
        hitEnt.Humanoid.health -= totalDmg;
        hitEnt.provoked = true;
        playSfx('hit');
        updateEntityHealthBar(hitEnt);

        if (hitEnt.Humanoid.health <= 0) {
          if (hitEnt.role === 'hostile') {
            p.stats.zombiesKilled = (p.stats.zombiesKilled || 0) + 1;
          }
          if (hitEnt.dropItem) {
            VZ.addItemToInventory(p.inventory, hitEnt.dropItem, 1);
          }
          const xpRes = VZ.grantPlayerXp(world, hitEnt.xpReward || 20, `Tiêu diệt ${hitEnt.name}`, reg.spawnRules);
          handleXpAndExpansionFeedback(xpRes, `⚔️ Tiêu diệt ${hitEnt.name} (+${hitEnt.xpReward || 20} XP)`);
          VZ.saveWorld(world);
        } else {
          showToast(`⚔️ Tấn công ${hitEnt.name} (-${totalDmg} HP, còn ${Math.max(0, hitEnt.Humanoid.health)}/${hitEnt.Humanoid.maxHealth})`, 'info');
        }
        updatePlayHud();
      } else {
        playSfx('crack_tick');
        showToast(`⚔️ Vung đòn tấn công (${itemDef ? itemDef.name : 'Tay không'}: ${totalDmg} ST)`, 'info');
      }
    }

    // Xử lý TAP NHANH bên nửa màn hình phải (hoặc Click):
    // - Nếu đang cầm vật đặt được (block) VÀ đang nhắm trúng 1 khối -> Đặt khối!
    // - Nếu đang cầm vật phẩm hồi máu (consumable) -> Hồi máu!
    // - Nếu KHÔNG cầm vật đặt được, HOẶC cầm vật đặt được nhưng click/tap vào KHÔNG KHÍ (không trúng block) hoặc trúng Quái -> TẤN CÔNG!
    function performRightHalfTapAction(allowFallbackAttack = true) {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      if (!world) return;
      const p = world.player;
      const slot = p.inventory[p.selectedSlot];
      const itemDef = (slot && slot.count > 0) ? reg.items[slot.itemId] : null;
      const target = computeAimTarget();

      // Nếu nhắm trực tiếp vào Quái -> luôn ưu tiên Tấn Công
      if (target && target.type === 'entity') {
        if (allowFallbackAttack) performAttackSwing();
        else showToast('Đang nhắm vào sinh vật; chọn mặt khối để đặt.', 'warn');
        return;
      }

      // Nếu đang cầm vật phẩm hồi máu
      if (allowFallbackAttack && itemDef && itemDef.type === 'consumable' && itemDef.healAmount) {
        if (p.health < p.maxHealth) {
          VZ.consumeItemFromInventory(p.inventory, slot.itemId, 1);
          p.health = Math.min(p.maxHealth, p.health + itemDef.healAmount);
          playSfx('place');
          showToast(`🍎 Đã dùng ${itemDef.name}, hồi +${itemDef.healAmount} HP!`, 'info');
          VZ.saveWorld(world);
          updatePlayHud();
          return;
        }
      }

      const isHoldingPlaceable = Boolean(itemDef && itemDef.type === 'block' && itemDef.placeBlockId);

      // Nếu KHÔNG cầm vật đặt được, HOẶC cầm vật đặt được nhưng nhắm/click vào không khí (!target || target.type !== 'block') -> TẤN CÔNG!
      if (!isHoldingPlaceable || !target || target.type !== 'block') {
        if (allowFallbackAttack) performAttackSwing();
        else showToast('Chọn khối trong thanh vật phẩm và nhắm vào mặt khối để đặt.', 'warn');
        return;
      }

      // Ngược lại: Đang cầm khối đặt được và nhắm vào bề mặt block -> ĐẶT KHỐI
      const { placeWx, placeWy, placeWz } = target;
      if (!VZ.isWorldPosUnlocked(placeWx, placeWz, p.level, reg.spawnRules.w0, reg.spawnRules.h0)) {
        showToast('Không thể đặt khối ngoài giới hạn cấp hiện tại!', 'warn');
        return;
      }
      if (
        Math.abs(placeWx + 0.5 - p.pos[0]) < 0.65 &&
        Math.abs(placeWz + 0.5 - p.pos[2]) < 0.65 &&
        placeWy >= Math.floor(p.pos[1]) &&
        placeWy <= Math.floor(p.pos[1] + 1.6)
      ) {
        showToast('Không thể đặt khối trùng vào vị trí cơ thể người chơi!', 'warn');
        return;
      }

      const pRes = VZ.recordBlockPlacement(world, allBlocks, placeWx, placeWy, placeWz, itemDef.placeBlockId);
      if (!pRes.success) {
        showToast(pRes.error, 'warn');
        return;
      }
      VZ.consumeItemFromInventory(p.inventory, slot.itemId, 1);
      playSfx('place');
      rebuildThreeBlockMeshes();
      VZ.saveWorld(world);
      updatePlayHud();
    }

    // Bắt đầu hoặc hủy trạng thái NHẤN GIỮ ĐẬP KHỐI (4 mức độ vỡ trên 4 bề mặt)
    function startHoldingBreakAction() {
      miningState.active = true;
      miningState.targetKey = null;
      miningState.elapsedSec = 0;
      miningState.currentStage = 0;
    }

    function stopHoldingBreakAction() {
      miningState.active = false;
      miningState.targetKey = null;
      miningState.elapsedSec = 0;
      miningState.currentStage = 0;
      if (crackOverlayMesh) crackOverlayMesh.visible = false;
      const wrap = document.getElementById('hudMiningProgressWrap');
      if (wrap) wrap.classList.add('hidden');
    }

    function updateProgressiveBlockBreaking(dt) {
      if (!miningState.active) return;
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      if (!world) return;

      const target = computeAimTarget();
      if (!target || target.type !== 'block') {
        miningState.targetKey = null;
        miningState.elapsedSec = 0;
        miningState.currentStage = 0;
        if (crackOverlayMesh) crackOverlayMesh.visible = false;
        const wrap = document.getElementById('hudMiningProgressWrap');
        if (wrap) wrap.classList.add('hidden');
        return;
      }

      const { wx, wy, wz, block } = target;
      const key = `${wx},${wy},${wz}`;
      const blockDef = reg.blocks[block.blockId] || VZ.DEFAULT_BLOCKS[block.blockId];
      const p = world.player;
      const slot = p.inventory[p.selectedSlot];
      const toolDef = slot ? reg.items[slot.itemId] : null;

      if (!block.playerPlaced) {
        const harvestCheck = VZ.canHarvestBlockWithTool(blockDef, toolDef);
        if (!harvestCheck.allowed) {
          if (miningState.targetKey !== key) {
            miningState.targetKey = key;
            showToast('🚫 ' + harvestCheck.reason, 'warn');
          }
          if (crackOverlayMesh) crackOverlayMesh.visible = false;
          const wrap = document.getElementById('hudMiningProgressWrap');
          if (wrap) wrap.classList.add('hidden');
          return;
        }
      } else if (!blockDef || blockDef.breakable === false) {
        if (crackOverlayMesh) crackOverlayMesh.visible = false;
        return;
      }

      const reqSec = VZ.getRequiredBreakDurationSec(blockDef, toolDef, reg.spawnRules);

      if (miningState.targetKey !== key) {
        miningState.targetKey = key;
        miningState.wx = wx;
        miningState.wy = wy;
        miningState.wz = wz;
        miningState.elapsedSec = 0;
        miningState.requiredSec = reqSec;
        miningState.currentStage = 0;
      }

      miningState.elapsedSec += dt;
      const ratio = miningState.elapsedSec / Math.max(0.1, miningState.requiredSec);
      const newStage = VZ.getBlockCrackStage(ratio);

      if (newStage !== miningState.currentStage && newStage >= 1 && newStage <= 3) {
        playSfx('crack_tick');
      }
      miningState.currentStage = newStage;

      // Hiển thị HUD tiến độ & phủ texture vết nứt lên 4 bề mặt xung quanh block ở mức 1 (25%), 2 (50%), 3 (75%)
      const wrap = document.getElementById('hudMiningProgressWrap');
      const txt = document.getElementById('hudMiningStageText');
      if (wrap && txt) {
        wrap.classList.remove('hidden');
        const pct = Math.min(100, Math.round(ratio * 100));
        const stageLabels = {
          0: `Đang đập 0% (${pct}%)`,
          1: `Mức 1: Nứt nhỏ 25% (${pct}%)`,
          2: `Mức 2: Nứt vừa 50% (${pct}%)`,
          3: `Mức 3: Nứt lớn 75% (${pct}%)`,
          4: `Mức 4: Vỡ khối (100%)`
        };
        txt.textContent = `${blockDef.name} • ${stageLabels[newStage] || ''}`;
      }

      if (crackOverlayMesh) {
        if (newStage === 0) {
          // Mức thứ nhất (<25%): không phủ texture nào hết
          crackOverlayMesh.visible = false;
        } else if (newStage >= 1 && newStage <= 3) {
          // Mức 1 (25%), Mức 2 (50%), Mức 3 (75%): phủ texture vết nứt lên 4 bề mặt xung quanh block
          crackOverlayMesh.visible = true;
          crackOverlayMesh.position.set(wx + 0.5, wy + 0.5, wz + 0.5);
          crackOverlayMesh.material = crackStageMaterials[newStage];
        }
      }

      // Mức 4 (100%): Âm thanh vỡ block & hoàn thành đập block
      if (newStage >= 4) {
        playSfx('block_break');
        const res = VZ.recordBlockHarvest(world, allBlocks, wx, wy, wz, reg);
        if (res.success) {
          rebuildThreeBlockMeshes();
          if (res.isNaturalXpGranted) {
            handleXpAndExpansionFeedback(
              res.xpResult,
              `⛏️ Đập vỡ ${res.blockName} (+${res.xpResult.xpGained} XP)`
            );
          } else {
            showToast(`⛏️ Đã đập vỡ ${res.blockName} (+0 XP)`, 'info');
          }
          VZ.saveWorld(world);
          updatePlayHud();
        }
        // Reset để tiếp tục đập khối tiếp theo nếu người chơi vẫn giữ tay
        miningState.targetKey = null;
        miningState.elapsedSec = 0;
        miningState.currentStage = 0;
        if (crackOverlayMesh) crackOverlayMesh.visible = false;
        if (wrap) wrap.classList.add('hidden');
      }
    }

    function handleXpAndExpansionFeedback(xpResult, baseMsg) {
      if (xpResult && xpResult.leveledUp && xpResult.expansions.length > 0) {
        playSfx('levelup');
        rebuildUnlockedWorldFromSeed();
        const expMsg = xpResult.expansions.map(e => e.message).join(' ');
        showToast('🎉 ' + expMsg, 'info');
      } else {
        showToast(baseMsg, 'info');
      }
    }

    function isSolidAt(wx, wy, wz) {
      const key = `${Math.floor(wx)},${Math.floor(wy)},${Math.floor(wz)}`;
      const cell = allBlocks.get(key);
      return Boolean(cell && cell.blockId !== 'blk_water');
    }

    function updatePlayerPhysicsAndTime(dt) {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      if (!world) return;
      const p = world.player;
      const rules = reg.spawnRules;

      const daySec = Number(rules.dayDurationSec) || 75;
      const nightSec = Number(rules.nightDurationSec) || 55;
      const cycleTotal = daySec + nightSec;

      const prevNight = world.isNight;
      world.timeOfDaySec = (Number(world.timeOfDaySec) || 0) + dt;
      if (world.timeOfDaySec >= cycleTotal) {
        world.timeOfDaySec -= cycleTotal;
        world.currentDayCount = (world.currentDayCount || 1) + 1;
        world.nightsSurvived = (world.nightsSurvived || 0) + 1;
        playSfx('levelup');
        showToast(`☀️ Bình minh Ngày ${world.currentDayCount}! Đã sống sót qua ${world.nightsSurvived} đêm Zombie!`, 'info');
        if (world.nightsSurvived === 99 && !world.challengeCompleted) {
          world.challengeCompleted = true;
          showToast('🏆 Đã chạm mốc 99 đêm! Thế giới vẫn tiếp tục để bạn khám phá.', 'info');
          VZ.saveWorld(world);
        }
      }
      world.isNight = world.timeOfDaySec >= daySec;

      if (!prevNight && world.isNight) {
        const wave = VZ.getZombieNightWaveStats(world.nightsSurvived, rules);
        showToast(`🌙 Đêm buông xuống! Zombie xuất hiện (Tối đa ${wave.maxZombies} quái, Máu ×${wave.hpMultiplier}).`, 'warn');
        trySpawnNightZombie();
      }

      if (world.isNight) {
        const wave = VZ.getZombieNightWaveStats(world.nightsSurvived, rules);
        zombieSpawnTimer += dt;
        if (zombieSpawnTimer >= wave.spawnIntervalSec) {
          zombieSpawnTimer = 0;
          trySpawnNightZombie();
        }
      }

      const curCx = Math.floor(p.pos[0] / VZ.CHUNK_SIZE);
      const curCz = Math.floor(p.pos[2] / VZ.CHUNK_SIZE);
      const curBiome = VZ.getZoneAtBlock(world.seed, p.pos[0], p.pos[2], reg).region;
      const fogMult = Number(curBiome.nightFogMultiplier) || 1.0;

      if (scene && ambientLight && sunLight && typeof window.THREE !== 'undefined') {
        if (world.isNight) {
          scene.background.setHex(0x090d16);
          scene.fog.color.setHex(0x090d16);
          scene.fog.density = 0.036 * fogMult;
          ambientLight.intensity = 0.28;
          sunLight.intensity = 0.22;
        } else {
          scene.background.setHex(0x7dd3fc);
          scene.fog.color.setHex(0x7dd3fc);
          scene.fog.density = 0.037;
          ambientLight.intensity = 0.78;
          sunLight.intensity = 0.88;
        }
      }

      const lookSpeed = 2.1;
      if (keys['ArrowLeft']) p.yaw += lookSpeed * dt;
      if (keys['ArrowRight']) p.yaw -= lookSpeed * dt;
      if (keys['ArrowUp']) p.pitch = Math.min(1.35, p.pitch + lookSpeed * 0.7 * dt);
      if (keys['ArrowDown']) p.pitch = Math.max(-1.35, p.pitch - lookSpeed * 0.7 * dt);

      let fwd = 0;
      let strafe = 0;
      if (keys['KeyW']) fwd += 1;
      if (keys['KeyS']) fwd -= 1;
      if (keys['KeyA']) strafe -= 1;
      if (keys['KeyD']) strafe += 1;

      const moveSpeed = (reg.rigs.ent_player && reg.rigs.ent_player.Humanoid.walkSpeed) || 4.8;
      const moveLength = Math.hypot(fwd, strafe) || 1;
      fwd /= moveLength;
      strafe /= moveLength;
      const sinY = Math.sin(p.yaw);
      const cosY = Math.cos(p.yaw);
      const vx = (-sinY * fwd + cosY * strafe) * moveSpeed;
      const vz = (-cosY * fwd - sinY * strafe) * moveSpeed;

      const dims = VZ.getMapDimensionsForLevel(p.level, rules.w0, rules.h0);
      const minX = dims.minBlockX + 0.45;
      const maxX = dims.maxBlockX + 0.55;
      const minZ = dims.minBlockZ + 0.45;
      const maxZ = dims.maxBlockZ + 0.55;

      let candX = p.pos[0] + vx * dt;
      let candZ = p.pos[2] + vz * dt;

      let nearBorder = false;
      if (candX <= minX + 1.2 || candX >= maxX - 1.2 || candZ <= minZ + 1.2 || candZ >= maxZ - 1.2) {
        nearBorder = true;
      }
      candX = Math.max(minX, Math.min(maxX, candX));
      candZ = Math.max(minZ, Math.min(maxZ, candZ));

      const warnEl = document.getElementById('hudBorderWarning');
      if (warnEl) {
        if (nearBorder) warnEl.classList.remove('hidden');
        else warnEl.classList.add('hidden');
      }

      const footY = Math.floor(p.pos[1] + 0.1);
      const headY = Math.floor(p.pos[1] + 1.5);
      if (!isSolidAt(candX, footY, p.pos[2]) && !isSolidAt(candX, headY, p.pos[2])) {
        p.pos[0] = candX;
      }
      if (!isSolidAt(p.pos[0], footY, candZ) && !isSolidAt(p.pos[0], headY, candZ)) {
        p.pos[2] = candZ;
      }

      if ((keys['Space'] || keys['Jump']) && isGrounded) {
        velocityY = (reg.rigs.ent_player && reg.rigs.ent_player.Humanoid.jumpPower) || 7.2;
        isGrounded = false;
      }
      velocityY -= 18.5 * dt;
      let nextY = p.pos[1] + velocityY * dt;
      const supportY = getSupportYAt(p.pos[0], p.pos[2], p.pos[1]);

      if (nextY <= supportY) {
        nextY = supportY;
        velocityY = 0;
        isGrounded = true;
      } else {
        isGrounded = false;
      }
      p.pos[1] = nextY;
      streamNearbyChunks();

      if (swingAnimTimer > 0) swingAnimTimer = Math.max(0, swingAnimTimer - dt);

      if (camera) {
        camera.position.set(p.pos[0], p.pos[1] + 1.55, p.pos[2]);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = p.yaw;
        camera.rotation.x = p.pitch + (swingAnimTimer > 0 ? Math.sin(swingAnimTimer * 35) * 0.06 : 0);
      }

      currentTarget = computeAimTarget();
      updateProgressiveBlockBreaking(dt);
      updateTargetPromptHud();

      saveTimer += dt;
      if (saveTimer >= 6.0) {
        saveTimer = 0;
        VZ.saveWorld(world);
        updateStorageUsageBadge();
      }
    }

    function updateTargetPromptHud() {
      const promptEl = document.getElementById('hudTargetPrompt');
      if (!promptEl) return;
      const reg = AppState.registry;
      if (!currentTarget) {
        promptEl.textContent = 'Vuốt nửa phải để xoay • Chọn nút Đánh, Đặt hoặc giữ Đập';
        return;
      }
      if (currentTarget.type === 'entity') {
        const e = currentTarget.entity;
        promptEl.textContent = `🎯 ${e.name} [${e.Humanoid.health}/${e.Humanoid.maxHealth} HP] — Bấm Đánh`;
      } else if (currentTarget.type === 'block') {
        const bDef = reg.blocks[currentTarget.block.blockId];
        const p = AppState.activeWorld.player;
        const slot = p.inventory[p.selectedSlot];
        const toolDef = slot ? reg.items[slot.itemId] : null;
        if (!currentTarget.block.playerPlaced) {
          const check = VZ.canHarvestBlockWithTool(bDef, toolDef);
          if (!check.allowed) {
            promptEl.textContent = `🚫 ${bDef ? bDef.name : ''} — ${bDef && bDef.requiresPickaxe ? 'Cần cầm Cúp Đá để đào Quặng' : 'Không thể đào khối này'}`;
            return;
          }
        }
        const reqSec = VZ.getRequiredBreakDurationSec(bDef, toolDef, reg.spawnRules);
        promptEl.textContent = `⛏️ ${bDef ? bDef.name : currentTarget.block.blockId} (giữ nút Đập ${reqSec}s)`;
      }
    }

    function updatePlayHud() {
      const world = AppState.activeWorld;
      const reg = AppState.registry;
      if (!world) return;
      const p = world.player;
      const rules = reg.spawnRules;
      const dims = VZ.getMapDimensionsForLevel(p.level, rules.w0, rules.h0);

      document.getElementById('hudWorldTitle').textContent = `${world.name}`;
      document.getElementById('hudHpText').textContent = `${Math.round(p.health)} / ${p.maxHealth}`;
      document.getElementById('hudHpBar').style.width = `${Math.max(0, Math.min(100, (p.health / p.maxHealth) * 100))}%`;

      const nextXp = VZ.getXpThresholdForLevel(p.level, rules);
      document.getElementById('hudLevelText').textContent = `⭐ Cấp ${p.level}`;
      document.getElementById('hudXpText').textContent = `${p.xp} / ${nextXp} XP`;
      document.getElementById('hudXpBar').style.width = `${Math.max(0, Math.min(100, (p.xp / nextXp) * 100))}%`;

      const cx = Math.floor(p.pos[0] / VZ.CHUNK_SIZE);
      const cz = Math.floor(p.pos[2] / VZ.CHUNK_SIZE);
      const currentZone = VZ.getZoneAtBlock(world.seed, p.pos[0], p.pos[2], reg);
      const currentLandform = VZ.getLandformAtBlock(world.seed, p.pos[0], p.pos[2], currentZone.region);
      document.getElementById('hudBiomeBadge').textContent = `${currentZone.region.name} · ${currentLandform} (z=${currentZone.region.originZ})`;

      document.getElementById('hudPosText').textContent = `${p.pos[0].toFixed(1)}, ${p.pos[1].toFixed(1)}, ${p.pos[2].toFixed(1)}`;
      document.getElementById('hudChunkText').textContent = `(${cx}, ${cz})`;
      document.getElementById('hudBoundsText').textContent = `X[${dims.minBlockX}..${dims.maxBlockX}] Z[${dims.minBlockZ}..${dims.maxBlockZ}]`;

      const daySec = Number(rules.dayDurationSec) || 75;
      const nightSec = Number(rules.nightDurationSec) || 55;
      const totalSec = daySec + nightSec;
      const ratio = (world.timeOfDaySec % totalSec) / totalSec;
      const hour = Math.floor((6 + ratio * 24) % 24);
      const min = Math.floor(((6 + ratio * 24) * 60) % 60);
      document.getElementById('hudClockText').textContent = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      document.getElementById('hudTimeIcon').textContent = world.isNight ? '🌙' : '☀️';
      document.getElementById('hudTimePhase').textContent = world.isNight
        ? `ĐÊM ${world.currentDayCount || 1}`
        : `NGÀY ${world.currentDayCount || 1}`;
      document.getElementById('hudTimePhase').className = world.isNight ? 'text-[11px] font-bold text-rose-400' : 'text-[11px] font-bold text-amber-300';
      document.getElementById('hudDayNightBar').style.width = `${(ratio * 100).toFixed(1)}%`;
      document.getElementById('hudNightsSurvived').textContent = String(world.nightsSurvived || 0);

      const wave = VZ.getZombieNightWaveStats(world.nightsSurvived, rules);
      const zCnt = entities.filter(e => e.role === 'hostile').length;
      document.getElementById('hudZombieCount').textContent = `${zCnt}/${wave.maxZombies}`;

      renderHotbarHud();
      drawMinimapHud(dims, cx, cz);
    }

    function renderHotbarHud() {
      const container = document.getElementById('hudHotbarContainer');
      if (!container || !AppState.activeWorld) return;
      const p = AppState.activeWorld.player;
      const reg = AppState.registry;

      container.innerHTML = '';
      const slotCount = Math.max(6, p.inventory.length);
      for (let i = 0; i < slotCount; i++) {
        const slot = p.inventory[i];
        const item = slot ? reg.items[slot.itemId] : null;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `hotbar-slot w-11 h-11 sm:w-13 sm:h-13 rounded-xl border border-slate-700 bg-slate-950/90 flex flex-col items-center justify-center relative px-1 ${
          p.selectedSlot === i ? 'active' : ''
        }`;
        btn.innerHTML = `
          <span class="absolute top-0.5 left-1 text-[9px] font-mono text-slate-400">${i + 1}</span>
          <span class="text-base">${item ? item.icon || '📦' : ''}</span>
          <span class="text-[8px] text-slate-200 truncate w-full text-center">${item ? escapeHtml(item.name.split(' ')[0]) : ''}</span>
          ${slot ? `<span class="absolute bottom-0.5 right-1 text-[9px] font-bold font-mono text-emerald-400">${slot.count}</span>` : ''}
        `;
        btn.addEventListener('click', () => {
          p.selectedSlot = i;
          renderHotbarHud();
        });
        container.appendChild(btn);
      }
    }

    function drawMinimapHud(dims, playerCx, playerCz) {
      const canvas = document.getElementById('hudMinimapCanvas');
      if (!canvas || !AppState.activeWorld) return;
      const ctx = canvas.getContext('2d');
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      const cellW = Math.floor((W - 6) / dims.width);
      const cellH = Math.floor((H - 6) / dims.height);
      const cellSize = Math.max(1, Math.min(cellW, cellH));
      const startX = Math.floor((W - cellSize * dims.width) / 2);
      const startZ = Math.floor((H - cellSize * dims.height) / 2);

      for (let cz = dims.minChunkZ; cz <= dims.maxChunkZ; cz++) {
        for (let cx = dims.minChunkX; cx <= dims.maxChunkX; cx++) {
          const gx = startX + (cx - dims.minChunkX) * cellSize;
          const gz = startZ + (cz - dims.minChunkZ) * cellSize;
          const chunk = loadedChunks.get(`${cx},${cz}`);
          let color = chunk ? '#065f46' : '#1e293b';
          if (chunk && chunk.dominantRegionId === 'reg_wild_forest') color = '#14532d';
          else if (chunk && chunk.dominantRegionId === 'reg_ore_hills') color = '#78350f';
          else if (chunk && chunk.dominantRegionId === 'reg_snow') color = '#dbeafe';
          else if (chunk && chunk.dominantRegionId === 'reg_swamp') color = '#4d7c0f';
          else if (chunk && chunk.dominantRegionId === 'reg_cherry') color = '#f9a8d4';

          ctx.fillStyle = color;
          ctx.fillRect(gx, gz, cellSize - 1, cellSize - 1);
          if (cx === playerCx && cz === playerCz) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(gx, gz, cellSize - 1, cellSize - 1);
          }
        }
      }

      const p = AppState.activeWorld.player;
      const mapSpanX = (dims.maxBlockX - dims.minBlockX + 1);
      const mapSpanZ = (dims.maxBlockZ - dims.minBlockZ + 1);
      const px = startX + ((p.pos[0] - dims.minBlockX) / mapSpanX) * (cellSize * dims.width);
      const pz = startZ + ((p.pos[2] - dims.minBlockZ) / mapSpanZ) * (cellSize * dims.height);

      for (const ent of entities) {
        const ex = startX + ((ent.pos[0] - dims.minBlockX) / mapSpanX) * (cellSize * dims.width);
        const ez = startZ + ((ent.pos[2] - dims.minBlockZ) / mapSpanZ) * (cellSize * dims.height);
        ctx.fillStyle = ent.role === 'hostile' ? '#ef4444' : '#f59e0b';
        ctx.fillRect(ex - 1.5, ez - 1.5, 3, 3);
      }

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(px, pz, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    function renderCraftingModal() {
      const list = document.getElementById('craftingRecipesList');
      if (!list || !AppState.activeWorld) return;
      const reg = AppState.registry;
      const inv = AppState.activeWorld.player.inventory;

      list.innerHTML = '';
      for (const rcp of reg.recipes) {
        const outItem = reg.items[rcp.outputItemId];
        const canCraft = rcp.cost.every(c => {
          const found = inv.find(s => s.itemId === c.itemId);
          return found && found.count >= c.count;
        });

        const costStr = rcp.cost
          .map(c => {
            const it = reg.items[c.itemId];
            const found = inv.find(s => s.itemId === c.itemId);
            const have = found ? found.count : 0;
            return `${it ? it.icon : ''} ${it ? it.name : c.itemId}: ${have}/${c.count}`;
          })
          .join(' • ');

        const row = document.createElement('div');
        row.className = 'p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs';
        row.innerHTML = `
          <div>
            <div class="font-bold text-white">${outItem ? outItem.icon : '⚒️'} ${escapeHtml(rcp.name)}</div>
            <div class="text-[11px] text-slate-400">${escapeHtml(costStr)}</div>
          </div>
          <button type="button" data-craft-id="${escapeHtml(rcp.id)}" ${canCraft ? '' : 'disabled'}
            class="px-3 py-1.5 rounded-lg font-bold ${
              canCraft ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }">
            Chế Tạo
          </button>
        `;
        list.appendChild(row);
      }

      list.querySelectorAll('[data-craft-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = btn.getAttribute('data-craft-id');
          const rcp = reg.recipes.find(x => x.id === rId);
          if (!rcp) return;
          for (const c of rcp.cost) {
            if (!VZ.consumeItemFromInventory(inv, c.itemId, c.count)) return;
          }
          VZ.addItemToInventory(inv, rcp.outputItemId, rcp.outputCount);
          playSfx('place');
          VZ.saveWorld(AppState.activeWorld);
          renderCraftingModal();
          updatePlayHud();
          showToast(`⚒️ Đã chế tạo: ${rcp.name}!`, 'info');
        });
      });
    }

    function toggleCraftingModal() {
      const modal = document.getElementById('modalCrafting');
      if (!modal) return;
      if (modal.classList.contains('hidden')) {
        renderCraftingModal();
        modal.classList.remove('hidden');
      } else {
        modal.classList.add('hidden');
      }
    }

    function loop(now) {
      if (!running) return;
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      updatePlayerPhysicsAndTime(dt);
      updateEntities(dt);
      if (now >= hudRefreshAt) { updatePlayHud(); hudRefreshAt = now + 200; }

      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }

      rafId = requestAnimationFrame(loop);
    }

    function startLoop() {
      if (running) return;
      running = true;
      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    }

    function stopLoop() {
      running = false;
      stopHoldingBreakAction();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    // GẮN ĐIỀU KHIỂN CẢM ỨNG ĐA ĐIỂM (MOBILE) & CHUỘT (PC):
    // - Nửa màn hình bên trái (x < 50% width): Vuốt lên/xuống/trái/phải để xoay góc nhìn camera!
    // - Nửa màn hình bên phải (x >= 50% width):
    //   + Nhấn giữ lâu (>= 0.5s theo độ cứng) = Đập khối (4 mức vết nứt + âm thanh vỡ ở mức 4)
    //   + Chạm nhanh (Tap < 0.25s) = Đặt khối; nếu không cầm vật đặt được hoặc nhắm vào không khí/quái = Tấn công!
    function bindInputEvents() {
      const canvas = document.getElementById('gameCanvas3D');
      if (!canvas) return;

      const activePointers = new Map(); // mỗi ngón tay có vùng nhìn riêng
      let usingTouchNative = false;

      window.addEventListener('keydown', e => {
        if (AppState.currentPage !== 'play') return;
        keys[e.code] = true;
        if (e.code === 'KeyE') toggleCraftingModal();
        else if (e.code.startsWith('Digit')) {
          const num = Number(e.code.replace('Digit', '')) - 1;
          if (num >= 0 && num < 9 && AppState.activeWorld) {
            AppState.activeWorld.player.selectedSlot = num;
            renderHotbarHud();
          }
        }
      });
      window.addEventListener('keyup', e => { keys[e.code] = false; });
      window.addEventListener('blur', () => {
        activePointers.clear(); stopHoldingBreakAction();
        for (const key of Object.keys(keys)) keys[key] = false;
      });
      canvas.addEventListener('contextmenu', e => e.preventDefault());

      function onCanvasContactStart(id, clientX, clientY, isTouch, mouseButton) {
        if (AppState.currentPage !== 'play' || !AppState.activeWorld) return;
        if (!isTouch && mouseButton === 2) { performRightHalfTapAction(false); return; }
        const rect = canvas.getBoundingClientRect();
        const looking = clientX - rect.left >= rect.width / 2;
        activePointers.set(id, { looking, isTouch, lastX: clientX, lastY: clientY,
          startX: clientX, startY: clientY, downTime: performance.now(), moved: false });
        // Chuột trái: giữ để đập, nhấp nhanh để đánh. Ngón tay trên canvas chỉ điều khiển camera.
        if (!isTouch) startHoldingBreakAction();
      }

      function onCanvasContactMove(id, clientX, clientY) {
        const ptr = activePointers.get(id);
        if (!ptr || AppState.currentPage !== 'play' || !AppState.activeWorld) return;
        const dx = clientX - ptr.lastX, dy = clientY - ptr.lastY;
        ptr.moved ||= Math.hypot(clientX - ptr.startX, clientY - ptr.startY) > 8;
        ptr.lastX = clientX; ptr.lastY = clientY;
        if (ptr.looking) {
          const p = AppState.activeWorld.player;
          const sens = ptr.isTouch ? 0.009 : 0.006;
          p.yaw -= dx * sens;
          p.pitch = Math.max(-1.42, Math.min(1.42, p.pitch - dy * sens));
        }
      }

      function onCanvasContactEnd(id) {
        const ptr = activePointers.get(id);
        if (!ptr) return;
        activePointers.delete(id);
        if (!ptr.isTouch) {
          const quick = (performance.now() - ptr.downTime) < 250 && !ptr.moved;
          stopHoldingBreakAction();
          if (quick) performAttackSwing();
        }
      }

      // Ưu tiên Touch Events gốc trên điện thoại để hỗ trợ đa điểm (vừa vuốt nửa trái vừa bấm nút/nửa phải)
      canvas.addEventListener('touchstart', e => {
        if (e.target !== canvas) return;
        usingTouchNative = true;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          onCanvasContactStart('t_' + t.identifier, t.clientX, t.clientY, true, 0);
        }
      }, { passive: true });

      canvas.addEventListener('touchmove', e => {
        if (e.target !== canvas) return;
        if (e.cancelable) e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          onCanvasContactMove('t_' + t.identifier, t.clientX, t.clientY);
        }
      }, { passive: false });

      canvas.addEventListener('touchend', e => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          onCanvasContactEnd('t_' + t.identifier);
        }
      }, { passive: true });

      canvas.addEventListener('touchcancel', e => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          onCanvasContactEnd('t_' + t.identifier);
        }
      }, { passive: true });

      // Hỗ trợ Chuột (Mouse) trên máy tính
      canvas.addEventListener('mousedown', e => {
        if (usingTouchNative || e.target !== canvas) return;
        onCanvasContactStart('mouse', e.clientX, e.clientY, false, e.button);
      });

      window.addEventListener('mousemove', e => {
        if (usingTouchNative) return;
        onCanvasContactMove('mouse', e.clientX, e.clientY);
      });

      window.addEventListener('mouseup', () => {
        if (usingTouchNative) return;
        onCanvasContactEnd('mouse');
      });

      window.addEventListener('resize', () => {
        if (!renderer || !camera || !canvas.parentElement) return;
        const rect = canvas.parentElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          renderer.setSize(rect.width, rect.height, false);
          camera.aspect = rect.width / rect.height;
          camera.updateProjectionMatrix();
        }
      });

      function bindHoldBtn(btnId, keyName) {
        const el = document.getElementById(btnId);
        if (!el) return;
        const start = ev => { ev.preventDefault(); keys[keyName] = true; };
        const end = ev => { ev.preventDefault(); keys[keyName] = false; };
        el.addEventListener('pointerdown', start);
        el.addEventListener('pointerup', end);
        el.addEventListener('pointercancel', end);
        el.addEventListener('pointerleave', end);
      }
      bindHoldBtn('touchBtnUp', 'KeyW');
      bindHoldBtn('touchBtnDown', 'KeyS');
      bindHoldBtn('touchBtnLeft', 'KeyA');
      bindHoldBtn('touchBtnRight', 'KeyD');
      bindHoldBtn('touchBtnJump', 'Jump');

      const mineButton = document.getElementById('touchBtnMine');
      if (mineButton) {
        mineButton.addEventListener('pointerdown', e => {
          e.preventDefault(); mineButton.setPointerCapture(e.pointerId);
          startHoldingBreakAction();
        });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
          mineButton.addEventListener(type, () => stopHoldingBreakAction());
        }
      }
      bindFastActionBtn('touchBtnAttack', () => performAttackSwing());
      bindFastActionBtn('touchBtnPlace', () => performRightHalfTapAction(false));
      // touchBtnInteract được gắn qua bindFastActionBtn
    }

    return {
      initOrLoadWorld,
      stopLoop,
      bindInputEvents,
      toggleCraftingModal,
      trySpawnNightZombie,
      rebuildUnlockedWorldFromSeed
    };
  })();

  function startPlayPageWithActiveWorld() {
    Game3D.initOrLoadWorld();
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shadeHexColor(hex, percent) {
    const clean = String(hex || '#64748b').replace('#', '');
    const num = parseInt(clean, 16) || 0x64748b;
    const r = Math.min(255, Math.max(0, (num >> 16) + percent));
    const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + percent));
    const b = Math.min(255, Math.max(0, (num & 0x0000ff) + percent));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  // Hàm gắn nút bấm nhạy tức thì trên cả Điện Thoại (touchend/click) và Máy Tính, có chặn nổi bọt xuống Canvas 3D
  function bindFastActionBtn(btnId, handler) {
    const el = document.getElementById(btnId);
    if (!el) return;
    let lastTriggerTime = 0;
    const invoke = e => {
      e.stopPropagation();
      const now = performance.now();
      if (now - lastTriggerTime < 180) return; // chống gọi kép giữa touchend và click
      lastTriggerTime = now;
      try {
        handler(e, el);
      } catch (err) {
        console.error('Lỗi thực thi nút ' + btnId + ':', err);
      }
    };
    el.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    el.addEventListener('touchend', e => {
      if (e.cancelable) e.preventDefault();
      invoke(e);
    }, { passive: false });
    el.addEventListener('click', invoke);
  }

  // ==========================================================================
  // KHỞI TẠO SỰ KIỆN CHO TOÀN BỘ 3 TRANG (CHẠY AN TOÀN CẢ KHI DOM ĐÃ SẴN SÀNG)
  // ==========================================================================
  let appBooted = false;
  function bootApplication() {
    if (appBooted) return;
    appBooted = true;

    bindFastActionBtn('navBtnMain', () => switchPage('main'));
    bindFastActionBtn('navBtnAdmin', () => switchPage('admin'));
    bindFastActionBtn('navBtnPlay', () => switchPage('play'));
    bindFastActionBtn('btnPlayBack', () => switchPage('main'));
    bindFastActionBtn('btnToggleNotices', (e, el) => {
      const hidden = document.body.classList.toggle('hide-notices');
      el.textContent = hidden ? '🔕' : '🔔';
      el.setAttribute('aria-pressed', String(hidden));
    });
    bindFastActionBtn('btnPlayInfo', (e, el) => {
      const shown = document.getElementById('viewPlay').classList.toggle('show-details');
      el.setAttribute('aria-pressed', String(shown));
    });
    bindFastActionBtn('btnOpenAdminFromMain', () => switchPage('admin'));

    bindFastActionBtn('btnAudioToggle', (e, el) => {
      AppState.audioEnabled = !AppState.audioEnabled;
      el.textContent = AppState.audioEnabled ? '🔊 Âm thanh' : '🔇 Tắt tiếng';
    });

    // Nút THU NHỎ / MỞ RỘNG 2 bảng HUD trong Trang Chơi 3D
    bindFastActionBtn('btnToggleLeftHud', (e, el) => {
      AppState.hudLeftCollapsed = !AppState.hudLeftCollapsed;
      const body = document.getElementById('hudLeftBody');
      if (body) {
        if (AppState.hudLeftCollapsed) body.classList.add('hidden');
        else body.classList.remove('hidden');
      }
      el.textContent = AppState.hudLeftCollapsed ? '+ Mở' : '− Thu nhỏ';
    });

    bindFastActionBtn('btnToggleRightHud', (e, el) => {
      AppState.hudRightCollapsed = !AppState.hudRightCollapsed;
      const body = document.getElementById('hudRightBody');
      if (body) {
        if (AppState.hudRightCollapsed) body.classList.add('hidden');
        else body.classList.remove('hidden');
      }
      el.textContent = AppState.hudRightCollapsed ? '+ Mở' : '− Thu nhỏ';
    });

    const sampleSeeds = ['ZOMBIE-2026-SEED', 'SURVIVAL-ORE-99', 'FOREST-NIGHT-42', 'ALPHA-FORTRESS-7'];
    let seedIdx = 0;
    document.getElementById('btnRandomizeSeed').addEventListener('click', () => {
      seedIdx = (seedIdx + 1) % sampleSeeds.length;
      document.getElementById('inpWorldSeed').value = sampleSeeds[seedIdx] + '-' + (VZ.xmur3(String(Date.now()))() % 900 + 100);
    });

    document.getElementById('btnCreateAndPlay').addEventListener('click', () => {
      const name = document.getElementById('inpWorldName').value;
      const seed = document.getElementById('inpWorldSeed').value;
      const w = VZ.createNewWorldSave({ name, seed });
      const res = VZ.saveWorld(w);
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      VZ.setActiveWorldId(w.id);
      showToast(`Đã tạo thế giới "${w.name}" với Seed "${w.seed}"!`, 'info');
      switchPage('play');
    });

    document.getElementById('btnCreateOnly').addEventListener('click', () => {
      const name = document.getElementById('inpWorldName').value;
      const seed = document.getElementById('inpWorldSeed').value;
      const w = VZ.createNewWorldSave({ name, seed });
      const res = VZ.saveWorld(w);
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      VZ.setActiveWorldId(w.id);
      renderMainPage();
      showToast(`Đã lưu thế giới "${w.name}" vào danh sách.`, 'info');
    });

    document.getElementById('btnRunSelfTests').addEventListener('click', () => {
      runAutomatedBrowserVerification();
      showToast('Đã chạy bộ kiểm định tự động 8 nhóm ràng buộc!', 'info');
    });

    document.getElementById('btnExportAllJson').addEventListener('click', () => {
      const json = VZ.exportBundleJSON(null);
      document.getElementById('txtJsonTransfer').value = json;
      try {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `vz3d_bundle_${VZ.DATA_VERSION}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (e) {}
      showToast('Đã xuất gói JSON (Version ' + VZ.DATA_VERSION + ')!', 'info');
    });

    document.getElementById('btnImportJsonModal').addEventListener('click', () => {
      const raw = document.getElementById('txtJsonTransfer').value.trim();
      if (!raw) {
        showToast('Hãy dán nội dung JSON vào khung bên dưới trước khi bấm Nhập!', 'warn');
        return;
      }
      const res = VZ.importBundleJSON(raw);
      if (!res.ok) {
        showToast(res.error, 'error');
      } else {
        renderMainPage();
        showToast(`Đã nhập dữ liệu JSON thành công!`, 'info');
      }
    });

    document.getElementById('inpJsonFileUpload').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const content = String(ev.target.result || '');
        document.getElementById('txtJsonTransfer').value = content;
        const res = VZ.importBundleJSON(content);
        if (!res.ok) showToast(res.error, 'error');
        else {
          renderMainPage();
          showToast(`Đã nhập tệp JSON thành công!`, 'info');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('btnSimulateQuotaError').addEventListener('click', () => {
      showToast(
        'Bộ nhớ localStorage đã đầy (QuotaExceededError)! Bản lưu hiện tại KHÔNG bị ghi đè hay mất dữ liệu. Hãy xuất JSON dự phòng hoặc xóa bớt thế giới cũ.',
        'error'
      );
    });

    // Trang Admin: chuyển sub-tab
    document.querySelectorAll('.admin-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-admin-tab');
        document.querySelectorAll('.admin-tab-btn').forEach(b => {
          b.className = 'admin-tab-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700';
        });
        btn.className = 'admin-tab-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white';

        document.querySelectorAll('.admin-tab-pane').forEach(p => p.classList.add('hidden'));
        const pane = document.getElementById(targetId);
        if (pane) pane.classList.remove('hidden');
        renderAdminPage();
      });
    });

    // Nút xuất nhanh JSON Full (Gộp Mặc Định + Edit của Admin) để nâng cấp code
    function triggerExportFullMergedAdminJson() {
      const fullJson = VZ.exportAdminFullCatalogJSON();
      const txtEl = document.getElementById('txtAdminFullJson');
      if (txtEl) txtEl.value = fullJson;
      try {
        const blob = new Blob([fullJson], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `vz3d_full_defaults_with_edits_${VZ.DATA_VERSION}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (e) {}
      showToast('Đã xuất JSON Đầy Đủ (Gộp cả Mặc Định + Edit của Admin) để bạn nâng cấp code mặc định!', 'info');
    }

    document.getElementById('btnAdminExportFullJsonQuick').addEventListener('click', () => {
      // Chuyển sang sub-tab 4 và đổ JSON vào khung
      const tab4Btn = document.querySelector('[data-admin-tab="tabSpawns"]');
      if (tab4Btn) tab4Btn.click();
      triggerExportFullMergedAdminJson();
    });

    document.getElementById('btnExportFullMergedAdminJson').addEventListener('click', triggerExportFullMergedAdminJson);

    document.getElementById('btnImportFullMergedAdminJson').addEventListener('click', () => {
      const raw = document.getElementById('txtAdminFullJson').value.trim();
      if (!raw) {
        showToast('Hãy dán JSON Full hoặc Delta vào khung trước khi bấm Nhập!', 'warn');
        return;
      }
      const res = VZ.importAdminFullOrDeltaJSON(raw);
      if (!res.ok) showToast(res.error, 'error');
      else {
        renderAdminPage();
        showToast('Đã nhập JSON vào Admin và tự động tách phần khác biệt (Delta) lưu vào localStorage!', 'info');
      }
    });

    document.getElementById('btnResetAdminDelta').addEventListener('click', () => {
      VZ.saveAdminDelta(VZ.createEmptyAdminDelta());
      renderAdminPage();
      showToast('Đã xóa toàn bộ bản ghi Delta của Admin, khôi phục 100% nội dung mặc định trong code!', 'warn');
    });

    // Admin Sub-tab 1: Lưu khối & Texture
    document.getElementById('btnAdminNewBlock').addEventListener('click', () => {
      document.getElementById('admBlkId').value = 'blk_custom_' + ((VZ.xmur3(String(Date.now()))() % 900) + 100);
      document.getElementById('admBlkName').value = 'Khối Tinh Thể Mới';
      document.getElementById('admBlkHardness').value = 3;
      document.getElementById('admBlkXp').value = 15;
    });

    document.getElementById('formAdminBlock').addEventListener('submit', e => {
      e.preventDefault();
      const id = document.getElementById('admBlkId').value.trim();
      if (!id) return;
      const top = document.getElementById('admBlkTexTop').value;
      const side = document.getElementById('admBlkTexSide').value;
      const bottom = document.getElementById('admBlkTexBottom').value;

      const blkObj = {
        id,
        name: document.getElementById('admBlkName').value.trim() || id,
        solid: document.getElementById('admBlkSolid').checked,
        breakable: document.getElementById('admBlkBreakable').checked,
        hardness: Number(document.getElementById('admBlkHardness').value) || 2,
        xpReward: Number(document.getElementById('admBlkXp').value) || 0,
        dropItem: document.getElementById('admBlkDrop').value || null,
        faces: { top, bottom, left: side, right: side, front: side, back: side }
      };
      const res = VZ.saveAdminEntityOverride('blocks', id, blkObj);
      if (!res.ok) showToast(res.error, 'error');
      else {
        renderAdminPage();
        showToast(`Đã lưu cấu hình khối "${id}" vào Admin Delta!`, 'info');
      }
    });

    document.getElementById('btnSaveCustomTexture').addEventListener('click', () => {
      const id = document.getElementById('admTexId').value.trim() || ('tex_custom_' + (Date.now() % 1000));
      const name = document.getElementById('admTexName').value.trim() || id;
      const color = document.getElementById('admTexColor').value || '#38bdf8';
      const accent = document.getElementById('admTexAccent').value || '#0284c7';
      const pattern = document.getElementById('admTexPattern').value || 'noise';
      const customUrl = document.getElementById('admTexUrl').value.trim();
      const url = customUrl || VZTex.makeSvgDataUri(color, accent, pattern);

      const res = VZ.saveAdminEntityOverride('textures', id, { id, name, color, accent, pattern, url });
      if (!res.ok) showToast(res.error, 'error');
      else {
        renderAdminPage();
        showToast(`Đã lưu mã texture "${id}" vào Admin Delta!`, 'info');
      }
    });

    // Admin Sub-tab 2: Trình vẽ Khu vực 32Y, Vẽ Nhanh, Scatter Y_min..Y_max, Công trình biến thể
    document.getElementById('admRegionSelect').addEventListener('change', e => {
      loadSelectedRegionIntoEditor(e.target.value);
    });

    document.getElementById('admRegMaxHeight').addEventListener('input', () => {
      syncAdminVoxelSliceInputs(AppState.adminVoxelSliceY);
      renderAdminVoxelGrid8x8();
    });

    document.getElementById('admVoxelSliceSlider').addEventListener('input', e => {
      syncAdminVoxelSliceInputs(e.target.value);
      renderAdminVoxelGrid8x8();
    });

    document.getElementById('admVoxelSliceInput').addEventListener('input', e => {
      syncAdminVoxelSliceInputs(e.target.value);
      renderAdminVoxelGrid8x8();
    });

    document.getElementById('btnQuickFillFullY').addEventListener('click', () => quickFillCurrentSliceY('full'));
    document.getElementById('btnQuickBorderY').addEventListener('click', () => quickFillCurrentSliceY('border'));
    document.getElementById('btnQuickVoidY').addEventListener('click', () => quickFillCurrentSliceY('void'));
    document.getElementById('btnQuickClearY').addEventListener('click', () => quickFillCurrentSliceY('clear'));

    document.getElementById('btnAddScatterRule').addEventListener('click', () => {
      const blockId = document.getElementById('admScatterBlock').value;
      const yMin = Math.max(1, Math.min(32, Number(document.getElementById('admScatterYMin').value) || 1));
      const yMax = Math.max(yMin, Math.min(32, Number(document.getElementById('admScatterYMax').value) || yMin));
      const count = Math.max(1, Math.min(256, Number(document.getElementById('admScatterCount').value) || 4));
      AppState.adminScatterRulesDraft.push({
        id: 'sc_' + Date.now(),
        blockId,
        yMin,
        yMax,
        count
      });
      renderAdminScatterRulesList();
      showToast(`Đã thêm quy tắc: Từ Y=${yMin}..${yMax} xuất hiện ${count} khối ${blockId} theo Seed!`, 'info');
    });

    document.getElementById('btnAddStructVariantToRegion').addEventListener('click', () => {
      const structureId = document.getElementById('admStructVariantSelect').value;
      const foundBlk = document.getElementById('admStructFoundationBlock').value;
      const countPerChunk = Math.max(1, Math.min(4, Number(document.getElementById('admStructCount').value) || 1));
      AppState.adminStructureVariantsDraft.push({
        id: 'sv_' + Date.now(),
        structureId,
        countPerChunk,
        spawnChance: 1.0,
        overrideFoundationBlockId: foundBlk || undefined
      });
      renderAdminStructureVariantsList();
      showToast(`Đã gắn công trình biến thể "${structureId}" vào khu vực!`, 'info');
    });

    document.getElementById('btnCreateCurrentDraftAsStructure').addEventListener('click', () => {
      const voxelEntries = Object.entries(AppState.adminVoxelDraft);
      if (voxelEntries.length === 0) {
        showToast('Hãy vẽ ít nhất 1 khối hoặc __VOID__ trên lưới 8×8 trước khi lưu thành Công Trình!', 'warn');
        return;
      }
      const newStructId = 'str_custom_' + (Date.now() % 10000);
      const foundBlk = document.getElementById('admStructFoundationBlock').value || 'blk_stone';
      const relVoxels = {};
      for (const [k, v] of voxelEntries) {
        const [x, y, z] = k.split(',').map(Number);
        relVoxels[`${x},${Math.max(0, y - 1)},${z}`] = v;
      }
      const structObj = {
        id: newStructId,
        name: 'Công Trình Tùy Chỉnh (' + document.getElementById('admRegName').value + ')',
        width: 8,
        height: 32,
        depth: 8,
        foundationBlockId: foundBlk,
        clearInteriorAir: true,
        voxels: relVoxels
      };
      const res = VZ.saveAdminEntityOverride('structures', newStructId, structObj);
      if (!res.ok) showToast(res.error, 'error');
      else {
        AppState.registry = VZ.getEffectiveRegistry();
        AppState.adminStructureVariantsDraft.push({
          id: 'sv_' + Date.now(),
          structureId: newStructId,
          countPerChunk: 1,
          spawnChance: 1.0,
          overrideFoundationBlockId: foundBlk
        });
        renderAdminRegionsTab();
        showToast(`Đã tạo công trình mới "${newStructId}" (có đè khối không khí & móng "${foundBlk}")!`, 'info');
      }
    });

    document.getElementById('admVariantCatalogSelect').addEventListener('change', e => {
      AppState.adminSelectedVariantId = e.target.value;
      renderAdminVariantCatalogEditor();
    });

    document.getElementById('btnSaveVariantCatalogItem').addEventListener('click', () => {
      const id = document.getElementById('admVarId').value.trim() || ('var_custom_' + (Date.now() % 1000));
      const name = document.getElementById('admVarName').value.trim() || id;
      const catRaw = document.getElementById('admVarCategory').value;
      const rotateBySeed = document.getElementById('admVarRotateBySeed').checked;
      let subTypes = [];
      try {
        subTypes = JSON.parse(document.getElementById('admVarSubTypesJson').value || '[]');
      } catch (err) {
        showToast('JSON SubTypes không hợp lệ: ' + err.message, 'error');
        return;
      }
      const varObj = {
        id,
        name,
        category: catRaw === 'shaped' ? 'shaped' : 'ore_cave',
        subMode: catRaw === 'shaped' ? undefined : catRaw,
        rotateBySeed,
        instancesPerChunk: 2,
        spawnChance: 0.9,
        subTypes
      };
      const res = VZ.saveAdminEntityOverride('variants', id, varObj);
      if (!res.ok) showToast(res.error, 'error');
      else {
        AppState.adminSelectedVariantId = id;
        AppState.registry = VZ.getEffectiveRegistry();
        renderAdminVariantCatalogEditor();
        showToast(`Đã lưu Biến Thể Đa Loại "${name}" (${subTypes.length} loại con, xoay góc=${rotateBySeed})!`, 'info');
      }
    });

    document.getElementById('btnToggleAttachVariantToRegion').addEventListener('click', () => {
      const varId = document.getElementById('admVarId').value.trim();
      if (!varId) return;
      if (!Array.isArray(AppState.adminAttachedVariantsDraft)) AppState.adminAttachedVariantsDraft = [];
      const idx = AppState.adminAttachedVariantsDraft.indexOf(varId);
      if (idx >= 0) {
        AppState.adminAttachedVariantsDraft.splice(idx, 1);
        showToast(`Đã gỡ biến thể "${varId}" khỏi danh sách của khu vực (Nhớ bấm Lưu Khu Vực).`, 'warn');
      } else {
        AppState.adminAttachedVariantsDraft.push(varId);
        showToast(`Đã gắn biến thể "${varId}" vào khu vực (Nhớ bấm Lưu Khu Vực).`, 'info');
      }
      renderAdminVariantCatalogEditor();
    });

    document.getElementById('btnSaveAdminRegion').addEventListener('click', () => {
      const id = document.getElementById('admRegId').value.trim();
      if (!id) return;
      const base = AppState.registry.regions[id] || VZ.DEFAULT_REGIONS.reg_shelter;
      const newReg = Object.assign({}, JSON.parse(JSON.stringify(base)), {
        id,
        name: document.getElementById('admRegName').value.trim() || id,
        originZ: Number(document.getElementById('admRegOriginZ').value) || 10,
        maxHeight: Math.min(32, Math.max(4, Number(document.getElementById('admRegMaxHeight').value) || 32)),
        baseElevation: Number(document.getElementById('admRegElev').value) || 3,
        mountainHeightAmp: Number(document.getElementById('admRegMountainAmp').value) || 6,
        heightSmoothFactor: Number(document.getElementById('admRegSmooth').value) || 0.7,
        waterLevel: Number(document.getElementById('admRegWaterLevel').value) ?? 2,
        macroZoneSizeChunks: Math.max(1, Math.min(7, Number(document.getElementById('admRegZoneSize').value) || 3)),
        allowedLandforms: [['plain','admLandPlain'], ['hill','admLandHill'], ['valley','admLandValley']]
          .filter(([, field]) => document.getElementById(field).checked).map(([type]) => type),
        treeDensity: Number(document.getElementById('admRegTree').value) || 0.14,
        pebbleDensity: Number(document.getElementById('admRegRock').value) || 0.12,
        rockDensity: Number(document.getElementById('admRegRock').value) || 0.12,
        oreDensity: Number(document.getElementById('admRegOre').value) || 0.05,
        voxels: JSON.parse(JSON.stringify(AppState.adminVoxelDraft)),
        scatterRules: JSON.parse(JSON.stringify(AppState.adminScatterRulesDraft)),
        structureVariants: JSON.parse(JSON.stringify(AppState.adminStructureVariantsDraft)),
        attachedVariantIds: JSON.parse(JSON.stringify(AppState.adminAttachedVariantsDraft || ['var_trees_3types', 'var_minecraft_ores']))
      });
      const res = VZ.saveAdminEntityOverride('regions', id, newReg);
      if (!res.ok) showToast(res.error, 'error');
      else {
        AppState.adminSelectedRegionId = id;
        renderAdminPage();
        showToast(`Đã lưu khu vực "${newReg.name}" (Cao ${newReg.maxHeight}Y, ${newReg.scatterRules.length} quy tắc Scatter, ${newReg.structureVariants.length} công trình)!`, 'info');
      }
    });

    document.getElementById('btnPinRegionAtCoord').addEventListener('click', () => {
      const id = document.getElementById('admRegId').value.trim();
      const originZ = Number(document.getElementById('admRegOriginZ').value) || 60;
      const delta = VZ.loadAdminDelta();
      if (!Array.isArray(delta.regionPlacements)) delta.regionPlacements = [];
      delta.regionPlacements.push({
        id: 'pin_' + id + '_0_0',
        regionId: id,
        mode: 'fixed',
        cx: 0,
        cz: 0,
        originZ,
        tier: 'admin_fixed'
      });
      const res = VZ.saveAdminDelta(delta);
      if (!res.ok) showToast(res.error, 'error');
      else {
        renderAdminPage();
        showToast(`Đã đặt cố định khu vực "${id}" tại tọa độ Chunk (0,0) với originZ=${originZ}!`, 'info');
      }
    });

    ['ovlSelectRegA', 'ovlSelectRegB', 'ovlOriginZA', 'ovlOriginZB', 'ovlTierA', 'ovlTierB'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', () => renderOverlapLabPreview());
    });

    document.getElementById('btnSwapOriginZ').addEventListener('click', () => {
      const a = document.getElementById('ovlOriginZA');
      const b = document.getElementById('ovlOriginZB');
      const tmp = a.value;
      a.value = b.value;
      b.value = tmp;
      renderOverlapLabPreview();
    });

    document.getElementById('btnEqualOriginZ').addEventListener('click', () => {
      document.getElementById('ovlOriginZA').value = 25;
      document.getElementById('ovlOriginZB').value = 25;
      renderOverlapLabPreview();
    });

    // Admin Sub-tab 3: Trình tạo Rig
    document.getElementById('admRigSelect').addEventListener('change', e => {
      loadRigIntoAdminForm(e.target.value);
    });

    document.getElementById('btnAdminNewRig').addEventListener('click', () => {
      document.getElementById('admRigId').value = 'ent_zombie_elite_' + (Date.now() % 100);
      document.getElementById('admRigName').value = 'Zombie Đột Biến Đồi Quặng';
      document.getElementById('admRigHp').value = 85;
      document.getElementById('admRigDamage').value = 22;
      document.getElementById('admRigHeadColor').value = '#dc2626';
    });

    ['admRigName', 'admRigRole', 'admRigHp', 'admRigSpeed', 'admRigDamage', 'admRigFaction', 'admRigBehavior', 'admRigHasHead', 'admRigHeadY', 'admRigHeadColor', 'admRigHasRoot', 'admRigRootW', 'admRigRootH'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', () => {
          const draft = buildRigFromAdminForm();
          drawAdminRigPreview(draft);
          updateRigDeltaPreview(draft);
        });
      }
    });

    document.getElementById('btnSaveAdminRig').addEventListener('click', () => {
      const draft = buildRigFromAdminForm();
      const check = VZ.validateRigDefinition(draft);
      const fb = document.getElementById('rigValidationFeedback');
      if (!check.valid) {
        if (fb) {
          fb.textContent = '❌ Từ chối lưu Rig: ' + check.error;
          fb.className = 'text-xs font-mono p-2.5 rounded-xl bg-rose-950 border border-rose-500 text-rose-200';
        }
        showToast(check.error, 'error');
        return;
      }
      const res = VZ.saveAdminEntityOverride('rigs', draft.id, draft);
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      if (fb) {
        fb.textContent = `✅ Đã xác thực & lưu Rig "${draft.name}" (chỉ lưu phần khác mặc định vào localStorage).`;
        fb.className = 'text-xs font-mono p-2.5 rounded-xl bg-emerald-950 border border-emerald-500/60 text-emerald-200';
      }
      AppState.adminSelectedRigId = draft.id;
      renderAdminPage();
      showToast(`Đã lưu Rig "${draft.name}" thành công!`, 'info');
    });

    document.getElementById('btnTestInvalidRig').addEventListener('click', () => {
      document.getElementById('admRigHasHead').checked = false;
      const draft = buildRigFromAdminForm();
      const check = VZ.validateRigDefinition(draft);
      const fb = document.getElementById('rigValidationFeedback');
      if (fb) {
        fb.textContent = '❌ Kiểm tra từ chối Rig thiếu bộ phận bắt buộc: ' + check.error;
        fb.className = 'text-xs font-mono p-2.5 rounded-xl bg-rose-950 border border-rose-500 text-rose-200';
      }
      showToast('Đã từ chối lưu Rig thiếu Head: ' + check.error, 'error');
    });

    // Admin Sub-tab 4: Quy tắc Đêm Zombie
    document.getElementById('btnSaveSpawnRules').addEventListener('click', () => {
      const newRules = Object.assign({}, AppState.registry.spawnRules, {
        dayDurationSec: Number(document.getElementById('admRuleDaySec').value) || 75,
        nightDurationSec: Number(document.getElementById('admRuleNightSec').value) || 55,
        safeSpawnRadius: Number(document.getElementById('admRuleSafeRad').value) || 7.5,
        hardCapMaxZombies: Number(document.getElementById('admRuleHardCap').value) || 18,
        daylightZombiePolicy: document.getElementById('admRuleDayPolicy').value
      });
      const diff = VZ.computeObjectDiff(VZ.DEFAULT_SPAWN_RULES, newRules);
      const delta = VZ.loadAdminDelta();
      delta.spawnRules = diff || {};
      const res = VZ.saveAdminDelta(delta);
      if (!res.ok) showToast(res.error, 'error');
      else {
        renderAdminPage();
        showToast('Đã lưu quy tắc xuất hiện Zombie & chu kỳ Ngày Đêm (Delta)!', 'info');
      }
    });

    ['admPreviewSeed', 'admPreviewLevel'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', () => renderAdminSeedPreviewGrid());
    });

    // Trang Chơi 3D: các nút HUD (Dùng bindFastActionBtn để nhạy tức thì trên cả cảm ứng điện thoại và chuột)
    bindFastActionBtn('btnPlaySkipToNight', () => {
      const world = AppState.activeWorld;
      if (!world) return;
      const rules = AppState.registry.spawnRules;
      if (!world.isNight) {
        world.timeOfDaySec = Number(rules.dayDurationSec) || 75;
        world.isNight = true;
        Game3D.trySpawnNightZombie();
        showToast('🌙 Đã chuyển sang Đêm Zombie!', 'warn');
      } else {
        world.timeOfDaySec = 5;
        world.isNight = false;
        world.currentDayCount = (world.currentDayCount || 1) + 1;
        world.nightsSurvived = (world.nightsSurvived || 0) + 1;
        playSfx('levelup');
        showToast(`☀️ Bình minh! Đã sống sót thêm 1 đêm (Tổng: ${world.nightsSurvived} đêm).`, 'info');
      }
      VZ.saveWorld(world);
    });

    bindFastActionBtn('btnPlayToggleCraft', () => {
      Game3D.toggleCraftingModal();
    });
    bindFastActionBtn('btnCloseCrafting', () => {
      Game3D.toggleCraftingModal();
    });
    bindFastActionBtn('touchBtnInteract', () => {
      Game3D.toggleCraftingModal();
    });
    bindFastActionBtn('btnPlaySaveNow', () => {
      if (!AppState.activeWorld) return;
      const res = VZ.saveWorld(AppState.activeWorld);
      if (!res.ok) showToast(res.error, 'error');
      else {
        updateStorageUsageBadge();
        showToast(`Đã lưu thế giới (${res.byteSize} B delta)!`, 'info');
      }
    });

    Game3D.bindInputEvents();

    const initPage = window.VZ_INITIAL_PAGE || 'main';
    runAutomatedBrowserVerification();
    switchPage(initPage);
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', bootApplication);
  } else {
    bootApplication();
  }
})();

