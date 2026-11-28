// ============================================================================
// SHARED CORE ENGINE: Voxel Zombie Survival 3D (v1.4.0)
// Nâng cấp:
// 1. Hệ thống Biến Thể (Variants) đầy đủ trong Code & Admin:
//    - Mỗi Biến Thể có nhiều loại con (subTypes, VD: Biến thể Cây có 3 loại cây
//      khác nhau) và tự động XOAY GÓC (0°, 90°, 180°, 270°) dựa theo Seed.
//    - Biến thể Loại 1 (shaped / Định hình): Sinh ra theo công trình Admin/mặc
//      định, đè khối không khí (__VOID__) và block móng dưới chân lên khu vực.
//    - Biến thể Loại 2A (ore_vein / Mạch quặng kiểu Minecraft): Sinh chùm mạch
//      quặng 3D liên kết từ yMin..yMax theo Seed.
//    - Biến thể Loại 2B (cave_worm / Hang động): Đục hang động uốn lượn từ trên
//      mặt đất đi xuống hoặc đi ngang vào sườn núi theo Seed.
// 2. Quy tắc Khai thác & Công cụ khởi đầu:
//    - KHÔNG cho đào đất nền (blk_grass, blk_dirt) và đá nền (blk_stone).
//    - Chỉ cho phép chặt cây (blk_wood, blk_leaves), nhặt Đá Cuội trên mặt đất
//      (blk_pebble), và đào Quặng (blk_coal_ore, blk_iron_ore, blk_gold_ore).
//    - Muốn đào Quặng bắt buộc phải cầm Cúp (toolClass: 'pickaxe') chế tạo từ
//      Gỗ (chặt cây) + Đá Cuội (nhặt trên mặt đất).
//    - Khởi đầu người chơi được trang bị 1 cây Rìu (itm_starter_axe) để vừa
//      đánh quái vừa chặt cây.
// 3. Địa hình Tự Điều Chỉnh Độ Cao Tạo Núi, Nước & Liên Kết Nhiều Khu 8×8:
//    - Mỗi ô 8×8 là 1 "Khu" (sub-chunk). Nhiều Khu 8×8 liên kết với nhau qua
//      Voronoi / Macro-Zone theo Seed để tạo nên 1 "Khu Vực" lớn hoặc nhỏ tùy
//      Seed.
//    - Các Khu 8×8 tự động nội suy và làm mượt độ cao với các Khu kế tiếp
//      (height smoothing & max slope clamping) để tạo sườn núi tự nhiên mà Khu
//      kế tiếp không bị đẩy độ cao quá nhiều hoặc quá thấp đột ngột.
//    - Có mực nước (Water Level) tự động lấp khối Nước (blk_water) ở các vùng
//      trũng/hồ/suối.
// ============================================================================
(function(global) {
  'use strict';

  const DATA_VERSION = '1.5.0';
  const MAP_ALGO_VERSION = 'v1.5-world-zones-landforms';
  const STORAGE_KEYS = {
    ADMIN_DELTA: 'vz3d_admin_delta_v1',
    WORLDS_INDEX: 'vz3d_worlds_index_v1',
    WORLD_PREFIX: 'vz3d_world_save_v1_',
    ACTIVE_WORLD_ID: 'vz3d_active_world_id_v1'
  };

  const VOID_CELL = '__VOID__';
  const CHUNK_SIZE = 8; // 1 "Khu" = 8x8 block; nhiều Khu 8x8 liên kết thành 1 "Khu Vực"
  const MAX_HEIGHT = 32;
  const DEFAULT_W0 = 3;
  const DEFAULT_H0 = 3;
  const DEFAULT_WATER_LEVEL = 2;

  // ==========================================================================
  // 1. DETERMINISTIC SEED & HASH FUNCTIONS (Không dùng Math.random())
  // ==========================================================================
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function() {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }

  function mulberry32(a) {
    return function() {
      let t = (a += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createSeededRNG(seedStr, salt = '') {
    const seedFn = xmur3(String(seedStr) + '::' + MAP_ALGO_VERSION + '::' + String(salt));
    return mulberry32(seedFn());
  }

  function coordHashFloat(seedStr, x, y, z = 0, tag = 'terrain') {
    const key = `${seedStr}|${MAP_ALGO_VERSION}|${tag}|${x}|${y}|${z}`;
    const h = xmur3(key)();
    return (h >>> 0) / 4294967296;
  }

  function smoothNoise2D(seedStr, wx, wz, scale = 12, tag = 'n2d') {
    const sx = wx / scale;
    const sz = wz / scale;
    const x0 = Math.floor(sx);
    const z0 = Math.floor(sz);
    const fx = sx - x0;
    const fz = sz - z0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fz * fz * (3 - 2 * fz);

    const n00 = coordHashFloat(seedStr, x0, z0, 0, tag);
    const n10 = coordHashFloat(seedStr, x0 + 1, z0, 0, tag);
    const n01 = coordHashFloat(seedStr, x0, z0 + 1, 0, tag);
    const n11 = coordHashFloat(seedStr, x0 + 1, z0 + 1, 0, tag);

    const nx0 = n00 * (1 - u) + n10 * u;
    const nx1 = n01 * (1 - u) + n11 * u;
    return nx0 * (1 - v) + nx1 * v;
  }

  // Xoay tọa độ cục bộ (rx, ry, rz) quanh tâm công trình (width, depth) theo góc 0, 90, 180, 270 độ
  function rotateVoxelCoord(rx, ry, rz, width, depth, angleDeg) {
    const a = ((Math.round(angleDeg / 90) * 90) % 360 + 360) % 360;
    const w = Math.max(1, Number(width) || 3);
    const d = Math.max(1, Number(depth) || 3);
    if (a === 90) {
      return [d - 1 - rz, ry, rx];
    } else if (a === 180) {
      return [w - 1 - rx, ry, d - 1 - rz];
    } else if (a === 270) {
      return [rz, ry, w - 1 - rx];
    }
    return [rx, ry, rz];
  }

  // ==========================================================================
  // 2. TOÀN BỘ NỘI DUNG MẶC ĐỊNH TRONG CODE (DEFAULT DEFINITIONS)
  // Đào được đất; đá nền và quặng cần Cúp; Đá Nền Đáy bất khả phá.
  // Chỉ tài nguyên tự nhiên và quái cho XP, khối tự đặt và đất nền cho 0 XP.
  // ==========================================================================
  const DEFAULT_BLOCKS = {
    blk_bedrock: {
      id: 'blk_bedrock',
      name: 'Đá Nền Đáy',
      category: 'terrain',
      solid: true,
      breakable: false,
      requiresPickaxe: false,
      hardness: 999,
      xpReward: 0,
      dropItem: null,
      faces: {
        top: 'tex_bedrock', bottom: 'tex_bedrock',
        left: 'tex_bedrock', right: 'tex_bedrock',
        front: 'tex_bedrock', back: 'tex_bedrock'
      }
    },
    blk_grass: {
      id: 'blk_grass',
      name: 'Đất Cỏ Tự Nhiên',
      category: 'terrain',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 1,
      xpReward: 0,
      dropItem: null,
      faces: {
        top: 'tex_grass_top', bottom: 'tex_dirt',
        left: 'tex_grass_side', right: 'tex_grass_side',
        front: 'tex_grass_side', back: 'tex_grass_side'
      }
    },
    blk_dirt: {
      id: 'blk_dirt',
      name: 'Đất Nền Núi',
      category: 'terrain',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 1,
      xpReward: 0,
      dropItem: null,
      faces: {
        top: 'tex_dirt', bottom: 'tex_dirt',
        left: 'tex_dirt', right: 'tex_dirt',
        front: 'tex_dirt', back: 'tex_dirt'
      }
    },
    blk_stone: {
      id: 'blk_stone',
      name: 'Đá Nền Núi (Cần Cúp)',
      category: 'terrain',
      solid: true,
      breakable: true,
      requiresPickaxe: true,
      hardness: 3,
      xpReward: 0,
      dropItem: 'itm_stone',
      faces: {
        top: 'tex_stone', bottom: 'tex_stone',
        left: 'tex_stone', right: 'tex_stone',
        front: 'tex_stone', back: 'tex_stone'
      }
    },
    blk_water: {
      id: 'blk_water',
      name: 'Nước Hồ / Suối',
      category: 'liquid',
      solid: false, // Đi lội qua được
      isLiquid: true,
      breakable: false,
      requiresPickaxe: false,
      hardness: 999,
      xpReward: 0,
      dropItem: null,
      faces: {
        top: 'tex_water', bottom: 'tex_water',
        left: 'tex_water', right: 'tex_water',
        front: 'tex_water', back: 'tex_water'
      }
    },
    blk_pebble: {
      id: 'blk_pebble',
      name: 'Đá Cuội Trên Mặt Đất (Nhặt Để Chế Cúp)',
      category: 'forage',
      solid: true,
      breakable: true, // Nhặt được ngay bằng tay hoặc Rìu để lấy đá chế Cúp
      requiresPickaxe: false,
      hardness: 1,
      xpReward: 4,
      dropItem: 'itm_stone',
      faces: {
        top: 'tex_pebble', bottom: 'tex_stone',
        left: 'tex_pebble', right: 'tex_pebble',
        front: 'tex_pebble', back: 'tex_pebble'
      }
    },
    blk_wood: {
      id: 'blk_wood',
      name: 'Gỗ Thân Cây (Chặt Bằng Rìu)',
      category: 'tree',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 2,
      xpReward: 6,
      dropItem: 'itm_wood',
      faces: {
        top: 'tex_wood_top', bottom: 'tex_wood_top',
        left: 'tex_wood_side', right: 'tex_wood_side',
        front: 'tex_wood_side', back: 'tex_wood_side'
      }
    },
    blk_leaves: {
      id: 'blk_leaves',
      name: 'Tán Lá Rừng',
      category: 'tree',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 1,
      xpReward: 2,
      dropItem: 'itm_apple',
      faces: {
        top: 'tex_leaves', bottom: 'tex_leaves',
        left: 'tex_leaves', right: 'tex_leaves',
        front: 'tex_leaves', back: 'tex_leaves'
      }
    },
    blk_coal_ore: {
      id: 'blk_coal_ore',
      name: 'Quặng Than (Cần Cúp Để Đào)',
      category: 'ore',
      solid: true,
      breakable: true,
      requiresPickaxe: true, // Bắt buộc phải chế tạo Cúp mới đào được Quặng
      hardness: 3,
      xpReward: 14,
      dropItem: 'itm_coal',
      faces: {
        top: 'tex_coal_ore', bottom: 'tex_coal_ore',
        left: 'tex_coal_ore', right: 'tex_coal_ore',
        front: 'tex_coal_ore', back: 'tex_coal_ore'
      }
    },
    blk_iron_ore: {
      id: 'blk_iron_ore',
      name: 'Quặng Sắt (Cần Cúp Để Đào)',
      category: 'ore',
      solid: true,
      breakable: true,
      requiresPickaxe: true,
      hardness: 4,
      xpReward: 20,
      dropItem: 'itm_iron',
      faces: {
        top: 'tex_iron_ore', bottom: 'tex_iron_ore',
        left: 'tex_iron_ore', right: 'tex_iron_ore',
        front: 'tex_iron_ore', back: 'tex_iron_ore'
      }
    },
    blk_gold_ore: {
      id: 'blk_gold_ore',
      name: 'Quặng Vàng (Cần Cúp Để Đào)',
      category: 'ore',
      solid: true,
      breakable: true,
      requiresPickaxe: true,
      hardness: 5,
      xpReward: 35,
      dropItem: 'itm_gold',
      faces: {
        top: 'tex_gold_ore', bottom: 'tex_gold_ore',
        left: 'tex_gold_ore', right: 'tex_gold_ore',
        front: 'tex_gold_ore', back: 'tex_gold_ore'
      }
    },
    blk_plank: {
      id: 'blk_plank',
      name: 'Ván Gỗ Xây Dựng',
      category: 'building',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 2,
      xpReward: 0,
      dropItem: 'itm_plank',
      faces: {
        top: 'tex_plank', bottom: 'tex_plank',
        left: 'tex_plank', right: 'tex_plank',
        front: 'tex_plank', back: 'tex_plank'
      }
    },
    blk_brick: {
      id: 'blk_brick',
      name: 'Tường Đá Phòng Thủ',
      category: 'building',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 3,
      xpReward: 0,
      dropItem: 'itm_brick',
      faces: {
        top: 'tex_brick', bottom: 'tex_brick',
        left: 'tex_brick', right: 'tex_brick',
        front: 'tex_brick', back: 'tex_brick'
      }
    },
    blk_crate: {
      id: 'blk_crate',
      name: 'Bàn Chế Tạo / Hòm Đồ',
      category: 'building',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 2,
      xpReward: 5,
      dropItem: 'itm_crate',
      interactive: true,
      faces: {
        top: 'tex_crate', bottom: 'tex_crate',
        left: 'tex_crate', right: 'tex_crate',
        front: 'tex_crate', back: 'tex_crate'
      }
    },
    blk_lamp: {
      id: 'blk_lamp',
      name: 'Đèn Lồng Trú Ẩn',
      category: 'building',
      solid: true,
      breakable: true,
      requiresPickaxe: false,
      hardness: 1,
      xpReward: 3,
      dropItem: 'itm_lamp',
      lightLevel: 12,
      faces: {
        top: 'tex_lamp', bottom: 'tex_lamp',
        left: 'tex_lamp', right: 'tex_lamp',
        front: 'tex_lamp', back: 'tex_lamp'
      }
    }
  };

  // CÔNG TRÌNH MẪU (STRUCTURES) DÙNG CHO BIẾN THỂ LOẠI 1 (BIẾN THỂ ĐỊNH HÌNH)
  // Bao gồm 3 loại Cây khác nhau (Cây Sồi Cổ Thụ, Cây Thông Cao, Cây Đa Tán Rộng) có hình dạng bất đối xứng để khi Xoay Góc (0/90/180/270) theo Seed sẽ thấy rõ hướng xoay!
  const DEFAULT_STRUCTURES = {
    str_tree_oak_1: {
      id: 'str_tree_oak_1',
      name: 'Cây Loại 1: Sồi Nhánh Lệch (Xoay Góc Theo Seed)',
      width: 3,
      height: 5,
      depth: 3,
      foundationBlockId: 'blk_dirt',
      clearInteriorAir: true,
      voxels: {
        '1,0,1': 'blk_wood',
        '1,1,1': 'blk_wood',
        '1,2,1': 'blk_wood',
        '2,1,1': 'blk_wood', // Nhánh cây vươn về hướng +X (khi xoay 0/90/180/270 sẽ đổi hướng)
        '2,2,1': 'blk_leaves',
        '1,3,1': 'blk_leaves', '0,2,1': 'blk_leaves', '1,2,0': 'blk_leaves', '1,2,2': 'blk_leaves'
      }
    },
    str_tree_pine_2: {
      id: 'str_tree_pine_2',
      name: 'Cây Loại 2: Thông Núi Cao (Xoay Góc Theo Seed)',
      width: 3,
      height: 6,
      depth: 3,
      foundationBlockId: 'blk_dirt',
      clearInteriorAir: true,
      voxels: {
        '1,0,1': 'blk_wood',
        '1,1,1': 'blk_wood',
        '1,2,1': 'blk_wood',
        '1,3,1': 'blk_wood',
        '1,2,2': 'blk_wood', // Cành phụ hướng +Z
        '0,2,1': 'blk_leaves', '2,2,1': 'blk_leaves', '1,2,0': 'blk_leaves',
        '0,3,1': 'blk_leaves', '2,3,1': 'blk_leaves', '1,3,2': 'blk_leaves',
        '1,4,1': 'blk_leaves'
      }
    },
    str_tree_banyan_3: {
      id: 'str_tree_banyan_3',
      name: 'Cây Loại 3: Cổ Thụ Rễ Khí & Tán Rộng (Xoay Góc Theo Seed)',
      width: 4,
      height: 5,
      depth: 4,
      foundationBlockId: 'blk_dirt',
      clearInteriorAir: true,
      voxels: {
        '1,0,1': 'blk_wood', '2,0,1': 'blk_wood', // Rễ phụ lệch hướng +X
        '1,1,1': 'blk_wood',
        '1,2,1': 'blk_wood', '1,2,2': 'blk_wood',
        '0,2,1': 'blk_leaves', '2,2,1': 'blk_leaves', '1,2,0': 'blk_leaves', '2,2,2': 'blk_leaves',
        '1,3,1': 'blk_leaves', '2,3,1': 'blk_leaves', '1,3,2': 'blk_leaves'
      }
    },
    str_shelter_cabin: {
      id: 'str_shelter_cabin',
      name: 'Nhà Trú Ẩn Khởi Đầu (Có Cửa VOID & Móng Đè Khu Vực)',
      width: 3,
      height: 3,
      depth: 3,
      foundationBlockId: 'blk_brick',
      clearInteriorAir: true,
      voxels: {
        '0,0,0': 'blk_plank', '1,0,0': 'blk_plank', '2,0,0': 'blk_plank',
        '0,0,1': 'blk_plank', '1,0,1': VOID_CELL,   '2,0,1': 'blk_plank',
        '0,0,2': 'blk_plank', '1,0,2': VOID_CELL,   '2,0,2': 'blk_plank',
        '0,1,0': 'blk_plank', '1,1,0': 'blk_lamp',  '2,1,0': 'blk_plank',
        '0,1,1': 'blk_plank', '1,1,1': VOID_CELL,   '2,1,1': 'blk_plank',
        '0,1,2': 'blk_plank', '1,1,2': VOID_CELL,   '2,1,2': 'blk_plank',
        '0,2,0': 'blk_plank', '1,2,0': 'blk_plank', '2,2,0': 'blk_plank',
        '0,2,1': 'blk_plank', '1,2,1': 'blk_plank', '2,2,1': 'blk_plank',
        '0,2,2': 'blk_plank', '1,2,2': 'blk_plank', '2,2,2': 'blk_plank'
      }
    },
    str_ore_outcrop: {
      id: 'str_ore_outcrop',
      name: 'Mỏm Đá Cuội & Quặng Lộ Thiên',
      width: 3,
      height: 3,
      depth: 3,
      foundationBlockId: 'blk_stone',
      clearInteriorAir: false,
      voxels: {
        '0,0,0': 'blk_pebble', '1,0,0': 'blk_coal_ore', '2,0,1': 'blk_pebble',
        '1,1,0': 'blk_iron_ore'
      }
    }
  };

  // ==========================================================================
  // HỆ THỐNG BIẾN THỂ ĐẦY ĐỦ (DEFAULT_VARIANTS)
  // Có 2 nhóm biến thể chính, mỗi biến thể có NHIỀU LOẠI CON (subTypes) và hỗ trợ XOAY GÓC THEO SEED:
  // 1. category = 'shaped' (Biến thể 1 - Định hình): Sinh ra theo công trình Admin/mặc định (VD: Cây có 3 loại cây, Nhà trú ẩn...), xoay góc 0/90/180/270 theo Seed, đè khối không khí (__VOID__) hoặc block dưới chân lên khu vực.
  // 2. category = 'ore_cave' (Biến thể 2 - Mạch Quặng Minecraft & Hang Động):
  //    - subMode = 'ore_vein': Sinh mạch quặng chùm 3D (Than, Sắt, Vàng, Đá cuội) từ yMin..yMax theo số lượng và kích thước mạch cố định theo Seed.
  //    - subMode = 'cave_carve': Đục hang động từ trên mặt đất đi xuống ('top_down') hoặc đi ngang vào lòng núi ('horizontal') bằng các đường hầm 3D xoay hướng theo Seed.
  // ==========================================================================
  const DEFAULT_VARIANTS = {
    var_trees_3types: {
      id: 'var_trees_3types',
      name: 'Biến Thể 1 (Định Hình): Quần Thể Cây Rừng (3 Loại Cây + Xoay Góc Theo Seed)',
      category: 'shaped', // Biến thể 1: Định hình từ công trình
      rotateBySeed: true, // Tự động xoay 0°, 90°, 180°, 270° theo Seed
      instancesPerChunk: 2,
      spawnChance: 0.9,
      subTypes: [
        { id: 'sub_oak', name: 'Loại 1: Cây Sồi Nhánh Lệch', structureId: 'str_tree_oak_1', weight: 40, foundationBlockId: 'blk_dirt' },
        { id: 'sub_pine', name: 'Loại 2: Cây Thông Núi Cao', structureId: 'str_tree_pine_2', weight: 35, foundationBlockId: 'blk_dirt' },
        { id: 'sub_banyan', name: 'Loại 3: Cây Cổ Thụ Rễ Khí', structureId: 'str_tree_banyan_3', weight: 25, foundationBlockId: 'blk_dirt' }
      ]
    },
    var_shelter_buildings: {
      id: 'var_shelter_buildings',
      name: 'Biến Thể 1 (Định Hình): Công Trình Trú Ẩn & Mỏm Đá Cuội (Xoay Góc Theo Seed)',
      category: 'shaped',
      rotateBySeed: true,
      instancesPerChunk: 1,
      spawnChance: 1.0,
      subTypes: [
        { id: 'sub_cabin', name: 'Nhà Trú Ẩn (Có Cửa VOID)', structureId: 'str_shelter_cabin', weight: 70, foundationBlockId: 'blk_brick' },
        { id: 'sub_outcrop', name: 'Mỏm Đá Cuội & Quặng', structureId: 'str_ore_outcrop', weight: 30, foundationBlockId: 'blk_stone' }
      ]
    },
    var_minecraft_ores: {
      id: 'var_minecraft_ores',
      name: 'Biến Thể 2A (Mạch Quặng Minecraft): 3 Loại Mạch Quặng Phân Tầng Y Theo Seed',
      category: 'ore_cave',
      subMode: 'ore_vein', // Kiểu mạch quặng liên kết chùm như Minecraft
      rotateBySeed: true,
      subTypes: [
        { id: 'vein_coal', name: 'Mạch Quặng Than (Tầng Nông & Mặt Đất)', blockId: 'blk_coal_ore', yMin: 2, yMax: 14, veinsPerChunk: 3, veinSize: 3, weight: 50 },
        { id: 'vein_iron', name: 'Mạch Quặng Sắt (Sườn Núi & Hang)', blockId: 'blk_iron_ore', yMin: 3, yMax: 18, veinsPerChunk: 2, veinSize: 3, weight: 35 },
        { id: 'vein_gold', name: 'Mạch Quặng Vàng (Đỉnh Núi Cao & Đáy Sâu)', blockId: 'blk_gold_ore', yMin: 5, yMax: 24, veinsPerChunk: 1, veinSize: 2, weight: 15 }
      ]
    },
    var_mountain_caves: {
      id: 'var_mountain_caves',
      name: 'Biến Thể 2B (Hang Động): Hang Từ Mặt Đất Xuống & Hang Đi Ngang Vào Núi',
      category: 'ore_cave',
      subMode: 'cave_carve', // Đục hang động từ mặt đất xuống hoặc đi ngang vào núi, làm lộ mạch quặng trong vách hang
      rotateBySeed: true,
      spawnChance: 0.75,
      subTypes: [
        { id: 'cave_top_down', name: 'Hang Giếng Từ Trên Mặt Đất Xuống', caveDirection: 'top_down', lengthSteps: 6, radius: 1.35, exposeOreBlockId: 'blk_coal_ore', weight: 50 },
        { id: 'cave_horizontal', name: 'Hang Hầm Đi Ngang Vào Sườn Núi', caveDirection: 'horizontal', lengthSteps: 7, radius: 1.35, exposeOreBlockId: 'blk_iron_ore', weight: 50 }
      ]
    }
  };

  // ÍT NHẤT 3 KHU VỰC MẶC ĐỊNH:
  // Mỗi ô 8×8 là 1 "Khu" (sub-chunk). Nhiều Khu 8×8 liên kết theo macroClusterScale (Voronoi theo Seed) để tạo nên 1 Khu Vực nhỏ hay lớn tùy Seed, và tự động điều chỉnh độ cao (mountainHeightAmp, smoothingFactor) để tạo núi liền mạch và hồ Nước (waterLevel).
  const DEFAULT_REGIONS = {
    reg_shelter: {
      id: 'reg_shelter',
      name: 'Vùng Trú Ẩn Thung Lũng Nước',
      biomeType: 'shelter',
      originZ: 10,
      maxHeight: 32,
      baseElevation: 3,
      mountainHeightAmp: 3,       // Biên độ tự nâng độ cao tạo đồi/núi nhẹ
      heightSmoothFactor: 0.75,   // Hệ số tự điều chỉnh độ cao với Khu 8x8 kế tiếp (0..1) để không bị chênh lệch đột ngột
      maxStepPerBlock: 1,         // Giới hạn chênh lệch tối đa giữa 2 block kề nhau
      waterLevel: 2,              // Mực nước hồ/suối tự nhiên
      macroZoneSizeChunks: 2,     // Số lượng Khu 8x8 liên kết trung bình thành 1 Khu Vực
      allowedLandforms: ['plain', 'valley'],
      treeDensity: 0.14,
      pebbleDensity: 0.14,        // Đá cuội rải trên mặt đất để người chơi nhặt chế tạo Cúp
      oreDensity: 0.05,
      nightFogMultiplier: 1.0,
      nightHazardMultiplier: 0.75,
      neutralSpawnChance: 0.35,
      guaranteedStarterResources: true,
      description: 'Thung lũng khởi đầu có hồ nước, cây gỗ, nhiều đá cuội trên mặt đất để nhặt chế Cúp và nhà trú ẩn.',
      voxels: {
        '5,1,3': 'blk_crate'
      },
      scatterRules: [
        { id: 'sc_shelter_pebbles', blockId: 'blk_pebble', yMin: 3, yMax: 4, count: 4 }
      ],
      structureVariants: [
        { id: 'sv_shelter_cabin', structureId: 'str_shelter_cabin', countPerChunk: 1, spawnChance: 1.0, fixedLocalX: 2, fixedLocalZ: 2, overrideFoundationBlockId: 'blk_brick' }
      ],
      attachedVariantIds: ['var_trees_3types', 'var_minecraft_ores']
    },
    reg_wild_forest: {
      id: 'reg_wild_forest',
      name: 'Rừng Hoang Suối Nguồn (3 Loại Cây Xoay Góc)',
      biomeType: 'forest',
      originZ: 20,
      maxHeight: 32,
      baseElevation: 3,
      mountainHeightAmp: 5,
      heightSmoothFactor: 0.7,
      maxStepPerBlock: 1,
      waterLevel: 2,
      macroZoneSizeChunks: 3,
      allowedLandforms: ['plain', 'hill', 'valley'],
      treeDensity: 0.25,
      pebbleDensity: 0.10,
      oreDensity: 0.04,
      nightFogMultiplier: 1.45,
      nightHazardMultiplier: 1.1,
      neutralSpawnChance: 0.65,
      guaranteedStarterResources: false,
      description: 'Quần thể nhiều Khu 8×8 liên kết có suối nước, 3 loại cây xoay góc theo Seed và hang nông.',
      voxels: {},
      scatterRules: [
        { id: 'sc_forest_pebble', blockId: 'blk_pebble', yMin: 3, yMax: 6, count: 3 }
      ],
      structureVariants: [],
      attachedVariantIds: ['var_trees_3types', 'var_minecraft_ores', 'var_mountain_caves']
    },
    reg_ore_hills: {
      id: 'reg_ore_hills',
      name: 'Dãy Núi Quặng & Hang Động (Tự Tạo Núi Cao)',
      biomeType: 'ore_hills',
      originZ: 30,
      maxHeight: 32,
      baseElevation: 5,
      mountainHeightAmp: 10,      // Tự động đẩy địa hình lên tạo dãy núi cao liên kết qua nhiều Khu 8x8
      heightSmoothFactor: 0.65,   // Làm mượt sườn núi giữa các Khu kế tiếp
      maxStepPerBlock: 2,
      waterLevel: 2,
      macroZoneSizeChunks: 3,
      allowedLandforms: ['plain', 'hill'],
      treeDensity: 0.04,
      pebbleDensity: 0.18,
      oreDensity: 0.16,
      nightFogMultiplier: 1.15,
      nightHazardMultiplier: 1.5,
      neutralSpawnChance: 0.15,
      guaranteedStarterResources: false,
      description: 'Nhiều Khu 8×8 liên kết tự nâng độ cao tạo núi lớn, có hang động đi từ mặt đất xuống hoặc đi ngang vào vách núi và nhiều mạch quặng.',
      voxels: {},
      scatterRules: [
        { id: 'sc_hills_iron_band', blockId: 'blk_iron_ore', yMin: 4, yMax: 12, count: 5 },
        { id: 'sc_hills_gold_peak', blockId: 'blk_gold_ore', yMin: 8, yMax: 18, count: 3 }
      ],
      structureVariants: [],
      attachedVariantIds: ['var_minecraft_ores', 'var_mountain_caves', 'var_trees_3types']
    },
    reg_snow: {
      id: 'reg_snow', name: 'Rừng Tuyết', biomeType: 'snow', originZ: 18,
      maxHeight: 32, baseElevation: 4, mountainHeightAmp: 6,
      allowedLandforms: ['plain', 'hill'], waterLevel: 1,
      treeDensity: 0.14, pebbleDensity: 0.13, oreDensity: 0.06,
      nightFogMultiplier: 1.3, nightHazardMultiplier: 1.3, neutralSpawnChance: 0.15,
      voxels: {}, scatterRules: [], structureVariants: [],
      attachedVariantIds: ['var_trees_3types', 'var_minecraft_ores']
    },
    reg_swamp: {
      id: 'reg_swamp', name: 'Đầm Lầy', biomeType: 'swamp', originZ: 15,
      maxHeight: 32, baseElevation: 2, mountainHeightAmp: 2,
      allowedLandforms: ['plain', 'valley'], waterLevel: 3,
      treeDensity: 0.21, pebbleDensity: 0.07, oreDensity: 0.03,
      nightFogMultiplier: 1.7, nightHazardMultiplier: 1.4, neutralSpawnChance: 0.25,
      voxels: {}, scatterRules: [], structureVariants: [],
      attachedVariantIds: ['var_trees_3types', 'var_minecraft_ores']
    },
    reg_cherry: {
      id: 'reg_cherry', name: 'Rừng Hoa Anh Đào', biomeType: 'cherry', originZ: 17,
      maxHeight: 32, baseElevation: 4, mountainHeightAmp: 4,
      allowedLandforms: ['plain', 'hill', 'valley'], waterLevel: 2,
      treeDensity: 0.18, pebbleDensity: 0.1, oreDensity: 0.04,
      nightFogMultiplier: 1.1, nightHazardMultiplier: 1.0, neutralSpawnChance: 0.6,
      voxels: {}, scatterRules: [], structureVariants: [],
      attachedVariantIds: ['var_cherry_trees', 'var_minecraft_ores']
    }
  };

  // Mặc định được sinh từ code: không xuất hiện trong bản lưu người chơi.
  for (const [id, name, top, side] of [
    ['blk_snow', 'Tuyết', 'tex_snow', 'tex_snow_side'],
    ['blk_mud', 'Bùn Đầm', 'tex_mud', 'tex_mud'],
    ['blk_cherry_grass', 'Cỏ Hoa Anh Đào', 'tex_cherry_grass', 'tex_cherry_side']
  ]) {
    DEFAULT_BLOCKS[id] = {
      ...DEFAULT_BLOCKS.blk_grass, id, name,
      faces: { top, bottom: 'tex_dirt', left: side, right: side, front: side, back: side }
    };
  }
  DEFAULT_BLOCKS.blk_cherry_leaves = {
    ...DEFAULT_BLOCKS.blk_leaves, id: 'blk_cherry_leaves', name: 'Tán Hoa Anh Đào',
    faces: Object.fromEntries(['top', 'bottom', 'left', 'right', 'front', 'back'].map(face => [face, 'tex_cherry_leaves']))
  };
  DEFAULT_STRUCTURES.str_tree_cherry = {
    ...DEFAULT_STRUCTURES.str_tree_oak_1, id: 'str_tree_cherry', name: 'Cây Hoa Anh Đào',
    voxels: Object.fromEntries(Object.entries(DEFAULT_STRUCTURES.str_tree_oak_1.voxels).map(([key, block]) => [key, block === 'blk_leaves' ? 'blk_cherry_leaves' : block]))
  };
  DEFAULT_VARIANTS.var_cherry_trees = {
    id: 'var_cherry_trees', name: 'Cây Hoa Anh Đào', category: 'shaped', rotateBySeed: true,
    instancesPerChunk: 2, spawnChance: 0.55,
    subTypes: [{ id: 'cherry', structureId: 'str_tree_cherry', weight: 100 }]
  };

  const DEFAULT_REGION_PLACEMENTS = [
    {
      id: 'place_origin_shelter',
      regionId: 'reg_shelter',
      mode: 'fixed',
      cx: 0,
      cz: 0,
      originZ: 50,
      tier: 'admin_fixed',
      note: 'Vùng trú ẩn cố định tại tâm map (0,0)'
    }
  ];

  const DEFAULT_RIGS = {
    ent_player: {
      id: 'ent_player',
      name: 'Người Sống Sót (Player)',
      role: 'player',
      Humanoid: {
        maxHealth: 100,
        health: 100,
        walkSpeed: 4.8,
        jumpPower: 7.5,
        attackDamage: 18,
        attackRange: 3.4,
        faction: 'survivor',
        state: 'idle',
        behaviorOnHit: 'player_controlled'
      },
      HumanoidRootPart: {
        offset: [0, 0.9, 0],
        size: [0.7, 1.8, 0.7],
        visible: false,
        color: '#38bdf8'
      },
      Head: {
        offset: [0, 1.55, 0],
        size: [0.5, 0.5, 0.5],
        color: '#f5d0a9',
        healthBarOffsetY: 0.45
      },
      parts: {
        Torso: { offset: [0, 0.95, 0], size: [0.55, 0.7, 0.32], color: '#2563eb' },
        LeftArm: { offset: [-0.4, 0.95, 0], size: [0.22, 0.65, 0.22], color: '#1d4ed8' },
        RightArm: { offset: [0.4, 0.95, 0], size: [0.22, 0.65, 0.22], color: '#1d4ed8' },
        LeftLeg: { offset: [-0.15, 0.35, 0], size: [0.23, 0.65, 0.23], color: '#1e293b' },
        RightLeg: { offset: [0.15, 0.35, 0], size: [0.23, 0.65, 0.23], color: '#1e293b' },
        Backpack: { offset: [0, 1.0, -0.24], size: [0.4, 0.48, 0.18], color: '#78350f' }
      }
    },
    ent_zombie_basic: {
      id: 'ent_zombie_basic',
      name: 'Zombie Cơ Bản',
      role: 'hostile',
      xpReward: 25,
      dropItem: 'itm_apple',
      Humanoid: {
        maxHealth: 45,
        health: 45,
        walkSpeed: 2.35,
        jumpPower: 6.0,
        attackDamage: 12,
        attackRange: 1.5,
        faction: 'undead',
        state: 'hunt',
        behaviorOnHit: 'aggressive'
      },
      HumanoidRootPart: {
        offset: [0, 0.9, 0],
        size: [0.7, 1.8, 0.7],
        visible: false,
        color: '#ef4444'
      },
      Head: {
        offset: [0, 1.55, 0],
        size: [0.52, 0.52, 0.52],
        color: '#4d7c0f',
        healthBarOffsetY: 0.45
      },
      parts: {
        Torso: { offset: [0, 0.95, 0], size: [0.56, 0.7, 0.34], color: '#365314' },
        LeftArm: { offset: [-0.4, 1.1, 0.25], size: [0.22, 0.65, 0.22], color: '#4d7c0f' },
        RightArm: { offset: [0.4, 1.1, 0.25], size: [0.22, 0.65, 0.22], color: '#4d7c0f' },
        LeftLeg: { offset: [-0.15, 0.35, 0], size: [0.23, 0.65, 0.23], color: '#1f2937' },
        RightLeg: { offset: [0.15, 0.35, 0], size: [0.23, 0.65, 0.23], color: '#1f2937' }
      }
    },
    ent_neutral_boar: {
      id: 'ent_neutral_boar',
      name: 'Hươu Rừng Trung Tính',
      role: 'neutral',
      xpReward: 15,
      dropItem: 'itm_apple',
      Humanoid: {
        maxHealth: 35,
        health: 35,
        walkSpeed: 2.6,
        jumpPower: 5.5,
        attackDamage: 6,
        attackRange: 1.3,
        faction: 'wildlife',
        state: 'wander',
        behaviorOnHit: 'flee'
      },
      HumanoidRootPart: {
        offset: [0, 0.65, 0],
        size: [0.8, 1.2, 0.9],
        visible: false,
        color: '#f59e0b'
      },
      Head: {
        offset: [0, 1.05, 0.45],
        size: [0.42, 0.42, 0.46],
        color: '#b45309',
        healthBarOffsetY: 0.4
      },
      parts: {
        Torso: { offset: [0, 0.7, 0], size: [0.65, 0.5, 0.9], color: '#92400e' },
        LeftLeg: { offset: [-0.22, 0.25, 0.28], size: [0.18, 0.5, 0.18], color: '#78350f' },
        RightLeg: { offset: [0.22, 0.25, 0.28], size: [0.18, 0.5, 0.18], color: '#78350f' },
        BackLeftLeg: { offset: [-0.22, 0.25, -0.28], size: [0.18, 0.5, 0.18], color: '#78350f' },
        BackRightLeg: { offset: [0.22, 0.25, -0.28], size: [0.18, 0.5, 0.18], color: '#78350f' }
      }
    }
  };

  // VẬT PHẨM VÀ CÔNG CỤ:
  // - Khởi đầu: 1 cây Rìu Khởi Đầu (itm_starter_axe, toolClass: 'axe') để vừa đánh quái vừa chặt cây!
  // - Muốn đào được Quặng: Phải chặt cây lấy Gỗ (itm_wood) + nhặt Đá Cuội trên mặt đất (itm_stone) -> vào Bàn Chế Tạo rèn Cúp Đá (itm_stone_pickaxe, toolClass: 'pickaxe').
  const DEFAULT_ITEMS = {
    itm_starter_axe: {
      id: 'itm_starter_axe',
      name: 'Rìu Khởi Đầu (Chặt Cây & Đánh Quái)',
      type: 'weapon',
      toolClass: 'axe',
      miningPower: 2,
      damageBonus: 12,
      icon: '🪓',
      description: 'Vũ khí khởi đầu dùng để đánh Zombie và chặt cây lấy gỗ. Không đào được quặng (cần chế Cúp).'
    },
    itm_stone_pickaxe: {
      id: 'itm_stone_pickaxe',
      name: 'Cúp Đá Khai Khoáng (Đào Quặng)',
      type: 'tool',
      toolClass: 'pickaxe',
      miningPower: 3,
      damageBonus: 8,
      icon: '⛏️',
      description: 'Chế tạo từ Gỗ + Đá Cuội nhặt trên mặt đất. Bắt buộc phải cầm Cúp này mới đào được các loại Quặng!'
    },
    itm_wood_pickaxe: {
      id: 'itm_wood_pickaxe',
      name: 'Cúp Gỗ Sơ Cấp (Đào Quặng)',
      type: 'tool',
      toolClass: 'pickaxe',
      miningPower: 2,
      damageBonus: 6,
      icon: '⛏️',
      description: 'Công cụ cúp cơ bản dùng để đào quặng.'
    },
    itm_stone_axe: {
      id: 'itm_stone_axe',
      name: 'Rìu Chiến Đá Nặng',
      type: 'weapon',
      toolClass: 'axe',
      miningPower: 3,
      damageBonus: 18,
      icon: '🪓',
      description: 'Chặt cây cực nhanh và tăng sát thương cận chiến chống Zombie.'
    },
    itm_iron_blade: {
      id: 'itm_iron_blade',
      name: 'Kiếm Sắt Chống Zombie',
      type: 'weapon',
      toolClass: 'sword',
      miningPower: 2,
      damageBonus: 30,
      icon: '⚔️',
      description: 'Vũ khí sát thương cao rèn từ quặng sắt đào được.'
    },
    itm_wood: {
      id: 'itm_wood',
      name: 'Gỗ Thân Cây',
      type: 'block',
      placeBlockId: 'blk_wood',
      icon: '🪵',
      description: 'Gỗ thu được khi chặt cây, dùng để chế tạo Cúp đào quặng hoặc ván gỗ.'
    },
    itm_stone: {
      id: 'itm_stone',
      name: 'Đá Cuội (Nhặt Trên Mặt Đất)',
      type: 'block',
      placeBlockId: 'blk_pebble',
      icon: '🪨',
      description: 'Đá cuội nhặt trên mặt đất, kết hợp với Gỗ để chế tạo Cúp đào quặng hoặc tường đá.'
    },
    itm_dirt: {
      id: 'itm_dirt',
      name: 'Khối Đất',
      type: 'block',
      placeBlockId: 'blk_dirt',
      icon: '🟫',
      description: 'Khối đất cơ bản.'
    },
    itm_plank: {
      id: 'itm_plank',
      name: 'Ván Gỗ Xây Dựng',
      type: 'block',
      placeBlockId: 'blk_plank',
      icon: '🧱',
      description: 'Ván gỗ chắc chắn để dựng căn cứ chống zombie.'
    },
    itm_brick: {
      id: 'itm_brick',
      name: 'Tường Đá Phòng Thủ',
      type: 'block',
      placeBlockId: 'blk_brick',
      icon: '🏰',
      description: 'Khối đá kiên cố bảo vệ người chơi trong đêm zombie.'
    },
    itm_lamp: {
      id: 'itm_lamp',
      name: 'Đèn Lồng Trú Ẩn',
      type: 'block',
      placeBlockId: 'blk_lamp',
      icon: '🏮',
      description: 'Thắp sáng khu vực trú ẩn và hang động vào ban đêm.'
    },
    itm_crate: {
      id: 'itm_crate',
      name: 'Bàn Chế Tạo',
      type: 'block',
      placeBlockId: 'blk_crate',
      icon: '📦',
      description: 'Nhấn phím E hoặc nút Chế Tạo để ghép Cúp đào quặng và vũ khí.'
    },
    itm_coal: {
      id: 'itm_coal',
      name: 'Than Đá (Đào Từ Quặng)',
      type: 'material',
      icon: '⚫',
      description: 'Nguyên liệu làm đèn lồng và luyện sắt.'
    },
    itm_iron: {
      id: 'itm_iron',
      name: 'Quặng Sắt',
      type: 'material',
      icon: '🔩',
      description: 'Nguyên liệu rèn kiếm sắt và tường kiên cố.'
    },
    itm_gold: {
      id: 'itm_gold',
      name: 'Quặng Vàng',
      type: 'material',
      icon: '🪙',
      description: 'Kim loại quý hiếm ở vùng núi quặng và hang sâu.'
    },
    itm_apple: {
      id: 'itm_apple',
      name: 'Trái Cây Rừng (+25 HP)',
      type: 'consumable',
      healAmount: 25,
      icon: '🍎',
      description: 'Sử dụng để hồi 25 máu ngay lập tức.'
    }
  };

  const DEFAULT_SPAWN_RULES = {
    dayDurationSec: 75,
    nightDurationSec: 55,
    safeSpawnRadius: 7.5,
    maxSpawnRadius: 18.0,
    baseMaxZombies: 4,
    zombiesPerNightAdd: 2,
    hardCapMaxZombies: 18,
    baseSpawnIntervalSec: 5.0,
    minSpawnIntervalSec: 1.6,
    hpScalePerNight: 0.18,
    maxHpMultiplier: 3.5,
    dmgScalePerNight: 0.14,
    maxDmgMultiplier: 3.0,
    speedScalePerNight: 0.05,
    maxSpeedMultiplier: 1.55,
    daylightZombiePolicy: 'burn_despawn',
    xpBaseThreshold: 40,
    xpThresholdGrowth: 30,
    baseBreakTimeSec: 0.5,
    hardnessBreakFactorSec: 0.25,
    w0: DEFAULT_W0,
    h0: DEFAULT_H0
  };

  // KHỞI ĐẦU LÀ 1 CÂY RÌU (itm_starter_axe) ĐỂ VỪA ĐÁNH QUÁI VỪA CHẶT CÂY!
  const DEFAULT_STARTER_INVENTORY = [
    { itemId: 'itm_starter_axe', count: 1 },
    { itemId: 'itm_plank', count: 10 },
    { itemId: 'itm_lamp', count: 2 },
    { itemId: 'itm_apple', count: 3 }
  ];

  // CÔNG THỨC CHẾ TẠO:
  // Công thức đầu tiên và quan trọng nhất: Chặt cây lấy Gỗ + Nhặt Đá Cuội trên mặt đất -> Chế Tạo Cúp Đá Khai Khoáng (itm_stone_pickaxe) để đào Quặng!
  const DEFAULT_RECIPES = [
    {
      id: 'rcp_stone_pickaxe',
      name: '⛏️ Cúp Đá Khai Khoáng (Bắt buộc để đào Quặng)',
      outputItemId: 'itm_stone_pickaxe',
      outputCount: 1,
      cost: [{ itemId: 'itm_wood', count: 2 }, { itemId: 'itm_stone', count: 2 }]
    },
    {
      id: 'rcp_planks',
      name: '🧱 4 Ván Gỗ Xây Dựng',
      outputItemId: 'itm_plank',
      outputCount: 4,
      cost: [{ itemId: 'itm_wood', count: 1 }]
    },
    {
      id: 'rcp_stone_axe',
      name: '🪓 Rìu Chiến Đá Nặng',
      outputItemId: 'itm_stone_axe',
      outputCount: 1,
      cost: [{ itemId: 'itm_wood', count: 2 }, { itemId: 'itm_stone', count: 3 }]
    },
    {
      id: 'rcp_brick',
      name: '🏰 4 Tường Đá Phòng Thủ',
      outputItemId: 'itm_brick',
      outputCount: 4,
      cost: [{ itemId: 'itm_stone', count: 2 }]
    },
    {
      id: 'rcp_lamp',
      name: '🏮 2 Đèn Lồng Trú Ẩn',
      outputItemId: 'itm_lamp',
      outputCount: 2,
      cost: [{ itemId: 'itm_wood', count: 1 }, { itemId: 'itm_coal', count: 1 }]
    },
    {
      id: 'rcp_iron_blade',
      name: '⚔️ Kiếm Sắt Chống Zombie',
      outputItemId: 'itm_iron_blade',
      outputCount: 1,
      cost: [{ itemId: 'itm_wood', count: 1 }, { itemId: 'itm_iron', count: 2 }]
    }
  ];

  // ==========================================================================
  // 3. QUẢN LÝ LOCALSTORAGE AN TOÀN, DELTA STORAGE & XUẤT JSON FULL MẶC ĐỊNH
  // ==========================================================================
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function computeObjectDiff(defaultObj, modifiedObj) {
    if (!defaultObj) return deepClone(modifiedObj);
    const diff = {};
    let hasChanges = false;
    for (const key of Object.keys(modifiedObj)) {
      const defVal = defaultObj[key];
      const modVal = modifiedObj[key];
      if (JSON.stringify(defVal) !== JSON.stringify(modVal)) {
        diff[key] = deepClone(modVal);
        hasChanges = true;
      }
    }
    return hasChanges ? diff : null;
  }

  function createEmptyAdminDelta() {
    return {
      version: DATA_VERSION,
      updatedAt: null,
      blocks: {},
      textures: {},
      structures: {},
      variants: {},
      regions: {},
      regionPlacements: [],
      rigs: {},
      items: {},
      spawnRules: {}
    };
  }

  function safeLocalStorageSet(key, valueStr) {
    try {
      localStorage.setItem(key, valueStr);
      return { ok: true, bytes: valueStr.length * 2 };
    } catch (err) {
      const isQuota =
        err &&
        (err.name === 'QuotaExceededError' ||
          err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
          err.code === 22 ||
          err.code === 1014);
      return {
        ok: false,
        isQuota,
        error: isQuota
          ? 'Bộ nhớ localStorage đã đầy (QuotaExceededError)! Bản lưu hiện tại KHÔNG bị ghi đè. Hãy xuất JSON dự phòng hoặc xóa bớt thế giới cũ.'
          : 'Không thể truy cập localStorage: ' + (err && err.message ? err.message : String(err))
      };
    }
  }

  function safeLocalStorageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeLocalStorageRemove(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadAdminDelta() {
    const raw = safeLocalStorageGet(STORAGE_KEYS.ADMIN_DELTA);
    if (!raw) return createEmptyAdminDelta();
    try {
      const parsed = JSON.parse(raw);
      return Object.assign(createEmptyAdminDelta(), parsed);
    } catch (e) {
      return createEmptyAdminDelta();
    }
  }

  function saveAdminDelta(delta) {
    const clean = Object.assign(createEmptyAdminDelta(), delta, {
      version: DATA_VERSION,
      updatedAt: new Date().toISOString()
    });
    return safeLocalStorageSet(STORAGE_KEYS.ADMIN_DELTA, JSON.stringify(clean));
  }

  function getEffectiveRegistry(customDelta = null) {
    const delta = customDelta || loadAdminDelta();
    const defaultTex = (global.VZTextures && global.VZTextures.DEFAULT_TEXTURES) || {};

    function mergeCatalog(defaults, deltaMap) {
      const out = {};
      for (const [id, defItem] of Object.entries(defaults)) {
        const d = deltaMap && deltaMap[id];
        if (d && d._disabled) continue;
        if (d) {
          const merged = deepClone(defItem);
          for (const [k, v] of Object.entries(d)) {
            if (
              v &&
              typeof v === 'object' &&
              !Array.isArray(v) &&
              merged[k] &&
              typeof merged[k] === 'object' &&
              !Array.isArray(merged[k])
            ) {
              merged[k] = Object.assign({}, merged[k], deepClone(v));
            } else {
              merged[k] = deepClone(v);
            }
          }
          out[id] = merged;
        } else {
          out[id] = deepClone(defItem);
        }
      }
      if (deltaMap) {
        for (const [id, d] of Object.entries(deltaMap)) {
          if (!defaults[id] && !d._disabled) {
            out[id] = deepClone(d);
          }
        }
      }
      return out;
    }

    const textures = mergeCatalog(defaultTex, delta.textures);
    const blocks = mergeCatalog(DEFAULT_BLOCKS, delta.blocks);
    const structures = mergeCatalog(DEFAULT_STRUCTURES, delta.structures);
    const variants = mergeCatalog(DEFAULT_VARIANTS, delta.variants);
    const regions = mergeCatalog(DEFAULT_REGIONS, delta.regions);
    const rigs = mergeCatalog(DEFAULT_RIGS, delta.rigs);
    const items = mergeCatalog(DEFAULT_ITEMS, delta.items);
    const spawnRules = Object.assign({}, DEFAULT_SPAWN_RULES, delta.spawnRules || {});

    const placements = deepClone(DEFAULT_REGION_PLACEMENTS);
    if (Array.isArray(delta.regionPlacements)) {
      for (const p of delta.regionPlacements) {
        const idx = placements.findIndex(x => x.id === p.id);
        if (idx >= 0) {
          if (p._disabled) placements.splice(idx, 1);
          else placements[idx] = Object.assign({}, placements[idx], p);
        } else if (!p._disabled) {
          placements.push(deepClone(p));
        }
      }
    }

    return {
      version: DATA_VERSION,
      textures,
      blocks,
      structures,
      variants,
      regions,
      regionPlacements: placements,
      rigs,
      items,
      spawnRules,
      recipes: deepClone(DEFAULT_RECIPES)
    };
  }

  function saveAdminEntityOverride(category, id, newEntityObj) {
    const defaultsMap = {
      blocks: DEFAULT_BLOCKS,
      textures: (global.VZTextures && global.VZTextures.DEFAULT_TEXTURES) || {},
      structures: DEFAULT_STRUCTURES,
      variants: DEFAULT_VARIANTS,
      regions: DEFAULT_REGIONS,
      rigs: DEFAULT_RIGS,
      items: DEFAULT_ITEMS
    };
    const catDefaults = defaultsMap[category];
    if (!catDefaults) return { ok: false, error: 'Danh mục không hợp lệ: ' + category };

    if (category === 'rigs') {
      const check = validateRigDefinition(newEntityObj);
      if (!check.valid) return { ok: false, error: check.error };
    }

    const delta = loadAdminDelta();
    if (!delta[category]) delta[category] = {};

    const defEntity = catDefaults[id];
    if (defEntity) {
      const diff = computeObjectDiff(defEntity, newEntityObj);
      if (diff) {
        delta[category][id] = diff;
      } else {
        delete delta[category][id];
      }
    } else {
      delta[category][id] = deepClone(newEntityObj);
    }

    return saveAdminDelta(delta);
  }

  function setAdminEntityDisabled(category, id, disabled) {
    const delta = loadAdminDelta();
    if (!delta[category]) delta[category] = {};
    if (disabled) {
      delta[category][id] = Object.assign({}, delta[category][id] || {}, { _disabled: true });
    } else if (delta[category][id]) {
      delete delta[category][id]._disabled;
      if (Object.keys(delta[category][id]).length === 0) {
        delete delta[category][id];
      }
    }
    return saveAdminDelta(delta);
  }

  function exportAdminFullCatalogJSON() {
    const reg = getEffectiveRegistry();
    const cleanTextures = {};
    for (const [k, t] of Object.entries(reg.textures)) {
      cleanTextures[k] = {
        id: t.id,
        name: t.name,
        color: t.color,
        accent: t.accent,
        pattern: t.pattern,
        customUrl: t.url && !t.url.startsWith('data:image/svg+xml') ? t.url : undefined
      };
    }
    return JSON.stringify(
      {
        exportType: 'VZ3D_FULL_MERGED_DEFAULTS_FOR_CODE_UPGRADE',
        version: DATA_VERSION,
        mapAlgoVersion: MAP_ALGO_VERSION,
        exportedAt: new Date().toISOString(),
        note: 'Bản JSON này gộp toàn bộ cấu hình mặc định VÀ mọi chỉnh sửa của Admin (Blocks, Textures, Structures, Variants 1 & 2, Regions, Rigs, Items, SpawnRules) để bạn dán nâng cấp trực tiếp vào code mặc định.',
        DEFAULT_BLOCKS: reg.blocks,
        DEFAULT_TEXTURES: cleanTextures,
        DEFAULT_STRUCTURES: reg.structures,
        DEFAULT_VARIANTS: reg.variants,
        DEFAULT_REGIONS: reg.regions,
        DEFAULT_REGION_PLACEMENTS: reg.regionPlacements,
        DEFAULT_RIGS: reg.rigs,
        DEFAULT_ITEMS: reg.items,
        DEFAULT_SPAWN_RULES: reg.spawnRules
      },
      null,
      2
    );
  }

  function importAdminFullOrDeltaJSON(jsonStr) {
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      return { ok: false, error: 'JSON không hợp lệ: ' + e.message };
    }
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Dữ liệu JSON rỗng.' };
    }
    if (parsed.exportType === 'VZ3D_FULL_MERGED_DEFAULTS_FOR_CODE_UPGRADE') {
      const categories = [
        ['blocks', parsed.DEFAULT_BLOCKS],
        ['structures', parsed.DEFAULT_STRUCTURES],
        ['variants', parsed.DEFAULT_VARIANTS],
        ['regions', parsed.DEFAULT_REGIONS],
        ['rigs', parsed.DEFAULT_RIGS],
        ['items', parsed.DEFAULT_ITEMS]
      ];
      for (const [cat, mapObj] of categories) {
        if (mapObj && typeof mapObj === 'object') {
          for (const [id, ent] of Object.entries(mapObj)) {
            saveAdminEntityOverride(cat, id, ent);
          }
        }
      }
      if (parsed.DEFAULT_SPAWN_RULES) {
        const diff = computeObjectDiff(DEFAULT_SPAWN_RULES, parsed.DEFAULT_SPAWN_RULES);
        const d = loadAdminDelta();
        d.spawnRules = diff || {};
        saveAdminDelta(d);
      }
      return { ok: true, mode: 'full_catalog_merged_to_delta' };
    }
    return importBundleJSON(jsonStr);
  }

  // ==========================================================================
  // 4. KIỂM TRA RIG NHÂN VẬT (BẮT BUỘC Head, Humanoid, HumanoidRootPart)
  // ==========================================================================
  function validateRigDefinition(rig) {
    if (!rig || typeof rig !== 'object') {
      return { valid: false, error: 'Cấu hình rig không hợp lệ.' };
    }
    if (!rig.id || typeof rig.id !== 'string') {
      return { valid: false, error: 'Rig thiếu ID định danh ổn định.' };
    }
    if (!rig.Head || typeof rig.Head !== 'object' || !Array.isArray(rig.Head.size) || !Array.isArray(rig.Head.offset)) {
      return { valid: false, error: 'Rig thiếu bộ phận bắt buộc: Head (cần có offset và size 3D).' };
    }
    if (!rig.HumanoidRootPart || typeof rig.HumanoidRootPart !== 'object' || !Array.isArray(rig.HumanoidRootPart.size) || !Array.isArray(rig.HumanoidRootPart.offset)) {
      return { valid: false, error: 'Rig thiếu bộ phận bắt buộc: HumanoidRootPart (gốc vị trí và va chạm).' };
    }
    if (!rig.Humanoid || typeof rig.Humanoid !== 'object') {
      return { valid: false, error: 'Rig thiếu thành phần bắt buộc: Humanoid (dữ liệu máu, tốc độ, trạng thái, phe).' };
    }
    if (rig.Humanoid.size || rig.Humanoid.isMesh || (rig.parts && rig.parts.Humanoid)) {
      return { valid: false, error: 'Vi phạm quy tắc Rig: Humanoid là thành phần dữ liệu, không được coi là một khối cơ thể 3D.' };
    }
    if (typeof rig.Humanoid.maxHealth !== 'number' || rig.Humanoid.maxHealth <= 0) {
      return { valid: false, error: 'Humanoid phải có maxHealth > 0.' };
    }
    if (typeof rig.Humanoid.walkSpeed !== 'number' || rig.Humanoid.walkSpeed < 0) {
      return { valid: false, error: 'Humanoid phải có walkSpeed hợp lệ.' };
    }
    if (!rig.Humanoid.faction || typeof rig.Humanoid.faction !== 'string') {
      return { valid: false, error: 'Humanoid phải khai báo phe (faction).' };
    }
    return { valid: true };
  }

  // ==========================================================================
  // 5. CÔNG THỨC TẠO MAP VÀ MỞ RỘNG THEO CẤP (LEVEL EXPANSION)
  // ==========================================================================
  function getMapDimensionsForLevel(level, w0 = DEFAULT_W0, h0 = DEFAULT_H0) {
    const L = Math.max(1, Math.floor(Number(level) || 1));
    const width = w0 + 2 * (L - 1);
    const accumulatedHalfRowsEachSide = (L - 1) * 0.5;
    const fullRowsEachSide = Math.floor((L - 1) / 2);
    const height = h0 + 2 * fullRowsEachSide;

    const minChunkX = -Math.floor(width / 2);
    const maxChunkX = minChunkX + width - 1;
    const minChunkZ = -Math.floor(height / 2);
    const maxChunkZ = minChunkZ + height - 1;

    return {
      level: L,
      w0,
      h0,
      width,
      height,
      accumulatedHalfRowsEachSide,
      fullRowsEachSide,
      minChunkX,
      maxChunkX,
      minChunkZ,
      maxChunkZ,
      minBlockX: minChunkX * CHUNK_SIZE,
      maxBlockX: (maxChunkX + 1) * CHUNK_SIZE - 1,
      minBlockZ: minChunkZ * CHUNK_SIZE,
      maxBlockZ: (maxChunkZ + 1) * CHUNK_SIZE - 1
    };
  }

  function isChunkUnlocked(cx, cz, level, w0 = DEFAULT_W0, h0 = DEFAULT_H0) {
    const b = getMapDimensionsForLevel(level, w0, h0);
    return cx >= b.minChunkX && cx <= b.maxChunkX && cz >= b.minChunkZ && cz <= b.maxChunkZ;
  }

  function isWorldPosUnlocked(wx, wz, level, w0 = DEFAULT_W0, h0 = DEFAULT_H0) {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    return isChunkUnlocked(cx, cz, level, w0, h0);
  }

  function getLevelExpansionDiff(oldLevel, newLevel, w0 = DEFAULT_W0, h0 = DEFAULT_H0) {
    const prev = getMapDimensionsForLevel(oldLevel, w0, h0);
    const next = getMapDimensionsForLevel(newLevel, w0, h0);
    const addedColsLeft = prev.minChunkX - next.minChunkX;
    const addedColsRight = next.maxChunkX - prev.maxChunkX;
    const addedRowsTop = prev.minChunkZ - next.minChunkZ;
    const addedRowsBottom = next.maxChunkZ - prev.maxChunkZ;
    return {
      oldLevel: prev.level,
      newLevel: next.level,
      prevDims: `${prev.width}×${prev.height}`,
      nextDims: `${next.width}×${next.height}`,
      addedColsLeft,
      addedColsRight,
      addedRowsTop,
      addedRowsBottom,
      message:
        `Lên cấp ${next.level}! Mở rộng map từ ${prev.width}×${prev.height} lên ${next.width}×${next.height} Khu 8×8 ` +
        `(+${addedColsLeft} cột trái, +${addedColsRight} cột phải` +
        (addedRowsTop > 0 || addedRowsBottom > 0
          ? `, +${addedRowsTop} hàng trên, +${addedRowsBottom} hàng dưới).`
          : `, tích lũy ${(next.accumulatedHalfRowsEachSide % 1).toFixed(1)} hàng trên/dưới).`)
    };
  }

  // ==========================================================================
  // 6. LIÊN KẾT NHIỀU KHU 8×8 THÀNH 1 KHU VỰC (MACRO-REGION CLUSTERING)
  //    & TỰ ĐỘNG ĐIỀU CHỈNH ĐỘ CAO TẠO NÚI MƯỢT GIỮA CÁC KHU KẾ TIẾP
  // ==========================================================================
  function compareRegionPriority(a, b) {
    const tierOrder = { base_terrain: 1, seed_template: 2, admin_fixed: 3, player_mod: 4 };
    const ta = tierOrder[a.tier] || 1;
    const tb = tierOrder[b.tier] || 1;
    if (ta !== tb) return ta - tb;
    const za = Number(a.originZ) || 0;
    const zb = Number(b.originZ) || 0;
    if (za !== zb) return za - zb;
    const ida = String(a.regionId || a.id || '');
    const idb = String(b.regionId || b.id || '');
    return ida === idb ? 0 : (ida > idb ? 1 : -1);
  }

  // Điểm gieo Zone tính bằng tọa độ thế giới. Ô 8x8 chỉ là đơn vị tải,
  // không phải đơn vị quyết định biome hay độ cao.
  const zoneSiteCaches = new WeakMap();
  function getZoneAtBlock(seedStr, wx, wz, registry) {
    const regions = registry.regions || DEFAULT_REGIONS;
    const avail = Object.values(regions).filter(r => !r._disabled);
    const pool = avail.filter(r => r.id !== 'reg_shelter');
    if (!pool.length) pool.push(...(avail.length ? avail : [DEFAULT_REGIONS.reg_shelter]));
    pool.sort((a, b) => (a.id > b.id ? 1 : -1));
    let siteCache = zoneSiteCaches.get(registry);
    if (!siteCache) { siteCache = new Map(); zoneSiteCaches.set(registry, siteCache); }
    const macroScale = 40; // trung bình 5 ô 8x8; bán kính thay đổi theo seed
    const gx = Math.floor(wx / macroScale);
    const gz = Math.floor(wz / macroScale);
    let winner = null;
    let runnerUp = null;
    const nearbySites = [];
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const mx = gx + dx;
        const mz = gz + dz;
        const cacheKey = `${seedStr}|${mx}|${mz}`;
        let site = siteCache.get(cacheKey);
        if (!site) {
          const origin = mx === 0 && mz === 0 && regions.reg_shelter && !regions.reg_shelter._disabled;
          const px = origin ? 4 : (mx + 0.2 + coordHashFloat(seedStr, mx, mz, 11, 'zone_x') * 0.6) * macroScale;
          const pz = origin ? 4 : (mz + 0.2 + coordHashFloat(seedStr, mx, mz, 12, 'zone_z') * 0.6) * macroScale;
          const region = origin ? regions.reg_shelter : pool[Math.floor(coordHashFloat(seedStr, mx, mz, 14, 'zone_biome') * pool.length)];
          const configuredSize = Math.max(1, Math.min(7, Number(region.macroZoneSizeChunks) || 3));
          const size = (0.72 + coordHashFloat(seedStr, mx, mz, 13, 'zone_size') * 0.7) * Math.max(0.6, Math.min(1.5, configuredSize / 3));
          site = { id: `zone_${mx}_${mz}`, region, centerX: px, centerZ: pz, size };
          if (siteCache.size > 2000) siteCache.clear();
          siteCache.set(cacheKey, site);
        }
        const distance = Math.hypot(wx - site.centerX, wz - site.centerZ) / site.size;
        site = { ...site, distance };
        nearbySites.push(site);
        if (!winner || distance < winner.distance) { runnerUp = winner; winner = site; }
        else if (!runnerUp || distance < runnerUp.distance) runnerUp = site;
      }
    }
    const blendWidth = 4 + Math.max(0, Math.min(1, Number(winner.region.heightSmoothFactor ?? 0.7))) * 7;
    return {
      ...winner, neighbor: runnerUp,
      nearbySites: nearbySites.filter(site => site.distance - winner.distance < 12),
      transition: runnerUp ? Math.max(0, Math.min(1, (runnerUp.distance - winner.distance) / blendWidth)) : 1
    };
  }

  function selectBiomeRegionForChunk(seedStr, cx, cz, registry) {
    return getZoneAtBlock(seedStr, cx * CHUNK_SIZE + 3.5, cz * CHUNK_SIZE + 3.5, registry).region;
  }

  function getLandformAtBlock(seedStr, wx, wz, region) {
    const allowed = Array.isArray(region.allowedLandforms) && region.allowedLandforms.length
      ? region.allowedLandforms : ['plain'];
    // Địa mạo liên tục trên toàn thế giới; Zone chỉ cho phép hoặc chặn từng kiểu.
    const field = smoothNoise2D(seedStr, wx, wz, 70, 'landform');
    const candidate = field > 0.59 ? 'hill' : field < 0.37 ? 'valley' : 'plain';
    return allowed.includes(candidate) ? candidate : 'plain';
  }

  // Tính độ cao mục tiêu (Target Anchor Elevation) tại tâm của một Khu (cx, cz)
  function getRawChunkTargetElevation(seedStr, cx, cz, registry) {
    return computeSeamlessSurfaceHeightAt(seedStr, cx * CHUNK_SIZE + 4, cz * CHUNK_SIZE + 4, null, MAX_HEIGHT, registry);
  }

  // Làm mượt và giới hạn chênh lệch độ cao giữa Khu (cx, cz) và 4 Khu kế tiếp xung quanh
  // Giúp các Khu tự động điều chỉnh độ cao để tạo núi liền mạch mà Khu kế tiếp không bị đẩy quá cao hoặc quá thấp!
  function getSmoothedChunkElevation(seedStr, cx, cz, registry) {
    return getRawChunkTargetElevation(seedStr, cx, cz, registry);
  }

  // Hàm cao độ toàn cục: không phụ thuộc thứ tự load hoặc biên của ô 8x8.
  function computeSeamlessSurfaceHeightAt(seedStr, wx, wz, biome, maxRegH, registry, zoneOverride = null) {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;

    // Khoảng trống xây căn cứ chuyển dần vào địa hình tự nhiên, không có mép phẳng 8x8.

    const zone = zoneOverride || getZoneAtBlock(seedStr, wx, wz, registry);
    const landformField = smoothNoise2D(seedStr, wx, wz, 70, 'landform');
    const shapeEase = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
    const hillStrength = shapeEase((landformField - 0.49) / 0.22);
    const valleyStrength = shapeEase((0.5 - landformField) / 0.21);
    const broad = smoothNoise2D(seedStr, wx, wz, 40, 'ground_broad') * 2.5;
    const hillNoise = smoothNoise2D(seedStr, wx, wz, 26, 'hill') * 1.8 + 0.7;
    const valleyNoise = (0.5 + smoothNoise2D(seedStr, wx, wz, 30, 'valley') * 0.8) * 2.0;
    function elevation(region) {
      const base = Number(region.baseElevation ?? 3);
      const allowed = region.allowedLandforms || ['plain'];
      const hill = allowed.includes('hill') ? hillStrength * hillNoise * Number(region.mountainHeightAmp ?? 4) * 0.55 : 0;
      const valley = allowed.includes('valley') ? valleyStrength * valleyNoise : 0;
      return base + broad + hill - valley;
    }
    // Nhiều Zone gần nhau cùng góp độ cao; giao điểm 3 Zone không làm nhảy bậc.
    let sum = 0, totalWeight = 0;
    for (const site of zone.nearbySites || [zone]) {
      const difference = site.distance - zone.distance;
      const weight = Math.exp(-Math.pow(difference / 4, 2));
      sum += elevation(site.region) * weight;
      totalWeight += weight;
    }
    const base = sum / totalWeight;
    const detailNoise = (smoothNoise2D(seedStr, wx, wz, 9, 'ground_detail') - 0.5) * 1.6;
    const distanceFromCamp = Math.hypot(wx - 3.5, wz - 3.5);
    const campBlend = Math.max(0, Math.min(1, (distanceFromCamp - 2.8) / 6));
    const rawY = Math.round(3 * (1 - campBlend) + (base + detailNoise) * campBlend);
    return Math.max(1, Math.min(maxRegH - 6, rawY));
  }

  function getOverlappingRegionsForChunk(seedStr, cx, cz, registry) {
    const regions = registry.regions || DEFAULT_REGIONS;
    const placements = registry.regionPlacements || DEFAULT_REGION_PLACEMENTS;
    const candidates = [];

    const baseRegion = selectBiomeRegionForChunk(seedStr, cx, cz, registry);
    if (baseRegion) {
      candidates.push({
        layerId: `base_${cx}_${cz}`,
        regionId: baseRegion.id,
        region: baseRegion,
        tier: 'base_terrain',
        originZ: Number(baseRegion.originZ) || 10
      });
    }

    const site = getZoneAtBlock(seedStr, cx * CHUNK_SIZE + 3.5, cz * CHUNK_SIZE + 3.5, registry);
    // Một mẫu ở tâm Zone, không đóng dấu giống nhau lên từng ô 8x8.
    if (cx === Math.floor(site.centerX / CHUNK_SIZE) && cz === Math.floor(site.centerZ / CHUNK_SIZE)) {
      const stampRegion = site.region;
      if (stampRegion && stampRegion.voxels && Object.keys(stampRegion.voxels).length > 0) {
        candidates.push({
          layerId: `seed_tpl_${cx}_${cz}_${stampRegion.id}`,
          regionId: stampRegion.id,
          region: stampRegion,
          tier: 'seed_template',
          originZ: Number(stampRegion.originZ) || 10
        });
      }
    }

    for (const p of placements) {
      if (p._disabled) continue;
      if (Number(p.cx) === cx && Number(p.cz) === cz && regions[p.regionId]) {
        const reg = regions[p.regionId];
        candidates.push({
          layerId: p.id || `admin_${p.regionId}_${cx}_${cz}`,
          regionId: reg.id,
          region: reg,
          tier: p.tier || 'admin_fixed',
          originZ: p.originZ !== undefined ? Number(p.originZ) : Number(reg.originZ) || 10,
          offsetX: Number(p.offsetX) || 0,
          offsetZ: Number(p.offsetZ) || 0
        });
      }
    }

    candidates.sort(compareRegionPriority);
    return candidates;
  }

  function resolveRegionOverlapPreview(layers) {
    const sorted = [...layers].sort(compareRegionPriority);
    const resolvedCells = {};

    for (const layer of sorted) {
      const ox = Number(layer.offsetX) || 0;
      const oy = Number(layer.offsetY) || 0;
      const oz = Number(layer.offsetZ) || 0;
      const voxels = layer.voxels || (layer.region && layer.region.voxels) || {};

      for (const [localCoord, val] of Object.entries(voxels)) {
        if (val === undefined || val === null || val === '') continue;

        const parts = localCoord.split(',').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) continue;
        const gx = parts[0] + ox;
        const gy = parts[1] + oy;
        const gz = parts[2] + oz;
        const key = `${gx},${gy},${gz}`;

        const prev = resolvedCells[key];
        const history = prev ? [...prev.history] : [];
        history.push({
          regionId: layer.regionId,
          originZ: layer.originZ,
          tier: layer.tier || 'seed_template',
          action: val === VOID_CELL ? 'VOID (Cố ý xóa khối / Khối không khí)' : `Đặt ${val}`
        });

        resolvedCells[key] = {
          x: gx,
          y: gy,
          z: gz,
          blockId: val === VOID_CELL ? null : val,
          isVoidCarved: val === VOID_CELL,
          winningRegionId: layer.regionId,
          winningOriginZ: layer.originZ,
          winningTier: layer.tier || 'seed_template',
          history
        };
      }
    }

    return {
      sortedOrder: sorted.map(l => ({
        regionId: l.regionId,
        originZ: l.originZ,
        tier: l.tier || 'seed_template'
      })),
      cells: resolvedCells
    };
  }

  // ==========================================================================
  // 7. THỰC THI HỆ THỐNG BIẾN THỂ (BIẾN THỂ 1 ĐỊNH HÌNH + XOAY GÓC THEO SEED,
  //    BIẾN THỂ 2A MẠCH QUẶNG MINECRAFT, BIẾN THỂ 2B HANG ĐỘNG TỪ MẶT ĐẤT XUỐNG / NGANG VÀO)
  // ==========================================================================
  function pickWeightedSubType(subTypes, rng) {
    if (!Array.isArray(subTypes) || subTypes.length === 0) return null;
    let totalW = 0;
    for (const st of subTypes) totalW += Math.max(1, Number(st.weight) || 10);
    let roll = rng() * totalW;
    for (const st of subTypes) {
      roll -= Math.max(1, Number(st.weight) || 10);
      if (roll <= 0) return st;
    }
    return subTypes[subTypes.length - 1];
  }

  function generateDeterministicScatterPositions(seedStr, cx, cz, regionId, ruleIndex, rule, maxRegionH = MAX_HEIGHT) {
    const yMin = Math.max(1, Math.min(maxRegionH - 1, Math.floor(Number(rule.yMin) || 1)));
    const yMax = Math.max(yMin, Math.min(maxRegionH - 1, Math.floor(Number(rule.yMax) || yMin)));
    const count = Math.max(0, Math.floor(Number(rule.count) || 0));
    if (count === 0 || !rule.blockId) return [];

    const candidates = [];
    for (let y = yMin; y <= yMax; y++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        for (let lz = 0; lz < CHUNK_SIZE; lz++) {
          candidates.push([lx, y, lz]);
        }
      }
    }

    const take = Math.min(count, candidates.length);
    const rng = createSeededRNG(seedStr, `scatter|${cx}|${cz}|${regionId}|${rule.id || ruleIndex}|${rule.blockId}|${yMin}-${yMax}`);

    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(rng() * (candidates.length - i));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    return candidates.slice(0, take).map(([lx, ly, lz]) => ({
      lx,
      ly,
      lz,
      blockId: rule.blockId
    }));
  }

  // Đặt 1 công trình có hỗ trợ XOAY GÓC (0°, 90°, 180°, 270°) theo Seed, đè khối không khí (VOID_CELL) và block dưới chân
  function stampStructureWithRotation(structDef, baseLx, baseLz, angleDeg, foundationBlk, anchorSurfY, surfaceHeights, wxStart, wzStart, maxRegH, biomeId, dominantOriginZ, blocks, metaTag = '') {
    const sw = Math.max(1, Number(structDef.width) || 3);
    const sd = Math.max(1, Number(structDef.depth) || 3);
    const rotW = (angleDeg === 90 || angleDeg === 270) ? sd : sw;
    const rotD = (angleDeg === 90 || angleDeg === 270) ? sw : sd;

    // 1. Đè block dưới chân công trình (foundationBlk) lên địa hình khu vực
    if (foundationBlk) {
      for (let dx = 0; dx < rotW; dx++) {
        for (let dz = 0; dz < rotD; dz++) {
          const lx = baseLx + dx;
          const lz = baseLz + dz;
          if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
          const wx = wxStart + lx;
          const wz = wzStart + lz;
          const localSurfY = surfaceHeights[`${lx},${lz}`] || anchorSurfY;
          const minY = Math.min(localSurfY, anchorSurfY);
          const maxY = Math.max(localSurfY, anchorSurfY);
          for (let fy = Math.max(1, minY); fy <= Math.min(maxRegH - 1, maxY); fy++) {
            const fKey = `${wx},${fy},${wz}`;
            if (blocks.get(fKey)?.blockId === 'blk_water') continue;
            if (foundationBlk === VOID_CELL) {
              blocks.delete(fKey);
            } else {
              blocks.set(fKey, {
                blockId: foundationBlk,
                naturalResource: foundationBlk !== 'blk_dirt' && foundationBlk !== 'blk_stone' && foundationBlk !== 'blk_grass',
                sourceRegionId: biomeId,
                sourceStructureId: structDef.id,
                rotationDeg: angleDeg,
                originZ: dominantOriginZ
              });
            }
          }
        }
      }
    }

    // 2. Đặt các khối của công trình sau khi đã xoay góc (angleDeg: 0, 90, 180, 270)
    for (const [relCoord, val] of Object.entries(structDef.voxels || {})) {
      if (val === undefined || val === null || val === '') continue;
      const [rx, ry, rz] = relCoord.split(',').map(Number);
      if ([rx, ry, rz].some(Number.isNaN)) continue;

      const [rotX, rotY, rotZ] = rotateVoxelCoord(rx, ry, rz, sw, sd, angleDeg);
      const lx = baseLx + rotX;
      const lz = baseLz + rotZ;
      const wy = anchorSurfY + 1 + rotY;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
      if (wy <= 0 || wy >= maxRegH) continue;

      const wx = wxStart + lx;
      const wz = wzStart + lz;
      const wKey = `${wx},${wy},${wz}`;

      if (val === VOID_CELL) {
        blocks.delete(wKey);
      } else {
        blocks.set(wKey, {
          blockId: val,
          naturalResource: true,
          sourceRegionId: biomeId,
          sourceStructureId: structDef.id,
          variantMeta: metaTag,
          rotationDeg: angleDeg,
          originZ: dominantOriginZ
        });
      }
    }
  }

  function applyStructureVariantsToChunk(seedStr, cx, cz, biome, dominantOriginZ, surfaceHeights, blocks, registry) {
    const variants = Array.isArray(biome.structureVariants) ? biome.structureVariants : [];
    const structuresCatalog = (registry && registry.structures) || DEFAULT_STRUCTURES;
    const wxStart = cx * CHUNK_SIZE;
    const wzStart = cz * CHUNK_SIZE;
    const maxRegH = Math.min(MAX_HEIGHT, Number(biome.maxHeight) || MAX_HEIGHT);

    for (let vIdx = 0; vIdx < variants.length; vIdx++) {
      const sv = variants[vIdx];
      if (!sv || !sv.structureId) continue;
      if (biome.id === 'reg_shelter' && (cx !== 0 || cz !== 0)) continue;
      const structDef = structuresCatalog[sv.structureId];
      if (!structDef || !structDef.voxels) continue;

      const countPerChunk = Math.max(1, Math.min(4, Math.floor(Number(sv.countPerChunk) || 1)));
      const chance = sv.spawnChance !== undefined ? Number(sv.spawnChance) : 1.0;

      for (let inst = 0; inst < countPerChunk; inst++) {
        const rng = createSeededRNG(seedStr, `struct|${cx}|${cz}|${biome.id}|${sv.id || vIdx}|${inst}`);
        if (rng() > chance) continue;

        const angles = [0, 90, 180, 270];
        const angleDeg = (cx === 0 && cz === 0 && sv.fixedLocalX !== undefined)
          ? 0
          : angles[Math.floor(rng() * 4) % 4];

        const sw = Math.max(1, Number(structDef.width) || 3);
        const sd = Math.max(1, Number(structDef.depth) || 3);
        const maxAnchorX = Math.max(0, CHUNK_SIZE - sw);
        const maxAnchorZ = Math.max(0, CHUNK_SIZE - sd);

        const baseLx = (sv.fixedLocalX !== undefined && inst === 0)
          ? Math.max(0, Math.min(maxAnchorX, Number(sv.fixedLocalX)))
          : Math.floor(rng() * (maxAnchorX + 1));
        const baseLz = (sv.fixedLocalZ !== undefined && inst === 0)
          ? Math.max(0, Math.min(maxAnchorZ, Number(sv.fixedLocalZ)))
          : Math.floor(rng() * (maxAnchorZ + 1));
        if (getZoneAtBlock(seedStr, wxStart + baseLx + sw / 2, wzStart + baseLz + sd / 2, registry).region.id !== biome.id) continue;

        const anchorSurfY = surfaceHeights[`${baseLx},${baseLz}`] || 3;
        const foundationBlk = sv.overrideFoundationBlockId !== undefined
          ? sv.overrideFoundationBlockId
          : structDef.foundationBlockId;

        stampStructureWithRotation(
          structDef, baseLx, baseLz, angleDeg, foundationBlk,
          anchorSurfY, surfaceHeights, wxStart, wzStart, maxRegH,
          biome.id, dominantOriginZ, blocks, `struct_var:${sv.id || vIdx}`
        );
      }
    }
  }

  // Thực thi toàn bộ các Biến Thể Đa Loại (DEFAULT_VARIANTS + Admin Custom Variants) gắn với khu vực:
  // - Biến thể 1 (shaped): Chọn ngẫu nhiên theo trọng số 1 trong nhiều loại con (VD: 1 trong 3 loại Cây) và xoay góc 0/90/180/270 dựa theo Seed!
  // - Biến thể 2A (ore_vein): Sinh chùm mạch quặng 3D kiểu Minecraft theo Seed.
  // - Biến thể 2B (cave_carve): Đục hang động từ trên mặt đất xuống ('top_down') hoặc đi ngang vào núi ('horizontal') theo hướng xoay từ Seed!
  function applyRegionVariantsToChunk(seedStr, cx, cz, biome, dominantOriginZ, surfaceHeights, blocks, registry) {
    const attachedIds = Array.isArray(biome.attachedVariantIds)
      ? biome.attachedVariantIds
      : ['var_trees_3types', 'var_minecraft_ores'];
    const variantsCatalog = (registry && registry.variants) || DEFAULT_VARIANTS;
    const structuresCatalog = (registry && registry.structures) || DEFAULT_STRUCTURES;
    const wxStart = cx * CHUNK_SIZE;
    const wzStart = cz * CHUNK_SIZE;
    const maxRegH = Math.min(MAX_HEIGHT, Number(biome.maxHeight) || MAX_HEIGHT);
    const waterLevel = biome.waterLevel !== undefined ? Number(biome.waterLevel) : DEFAULT_WATER_LEVEL;

    for (let aIdx = 0; aIdx < attachedIds.length; aIdx++) {
      const varId = attachedIds[aIdx];
      const varDef = variantsCatalog[varId];
      if (!varDef || varDef._disabled) continue;

      // ----------------------------------------------------------------------
      // LOẠI 1: BIẾN THỂ ĐỊNH HÌNH ĐA LOẠI + XOAY GÓC THEO SEED (VD: 3 loại Cây)
      // ----------------------------------------------------------------------
      if (varDef.category === 'shaped') {
        const instances = Math.max(1, Math.min(6, Number(varDef.instancesPerChunk) || 2));
        const chance = varDef.spawnChance !== undefined ? Number(varDef.spawnChance) : 0.85;

        for (let i = 0; i < instances; i++) {
          const rng = createSeededRNG(seedStr, `var_shaped|${cx}|${cz}|${biome.id}|${varDef.id}|${i}`);
          if (rng() > chance) continue;

          const chosenSub = pickWeightedSubType(varDef.subTypes, rng);
          if (!chosenSub || !chosenSub.structureId) continue;
          const structDef = structuresCatalog[chosenSub.structureId];
          if (!structDef) continue;

          const angles = [0, 90, 180, 270];
          const angleDeg = varDef.rotateBySeed !== false ? angles[Math.floor(rng() * 4) % 4] : 0;

          const sw = Math.max(1, Number(structDef.width) || 3);
          const sd = Math.max(1, Number(structDef.depth) || 3);
          const baseLx = Math.floor(rng() * Math.max(1, CHUNK_SIZE - sw + 1));
          const baseLz = Math.floor(rng() * Math.max(1, CHUNK_SIZE - sd + 1));
          if (getZoneAtBlock(seedStr, wxStart + baseLx + sw / 2, wzStart + baseLz + sd / 2, registry).region.id !== biome.id) continue;

          // Tránh đặt đè lên nhà trú ẩn ở trung tâm chunk (0,0)
          if (cx === 0 && cz === 0 && baseLx >= 1 && baseLx <= 5 && baseLz >= 1 && baseLz <= 5) continue;

          const anchorSurfY = surfaceHeights[`${baseLx},${baseLz}`] || 3;
          // Không mọc cây dưới mặt hồ nước
          if (anchorSurfY <= waterLevel && blocks.get(`${wxStart + baseLx},${waterLevel},${wzStart + baseLz}`)?.blockId === 'blk_water') {
            continue;
          }

          const foundationBlk = chosenSub.foundationBlockId || structDef.foundationBlockId;
          stampStructureWithRotation(
            structDef, baseLx, baseLz, angleDeg, foundationBlk,
            anchorSurfY, surfaceHeights, wxStart, wzStart, maxRegH,
            biome.id, dominantOriginZ, blocks, `${varDef.id}:${chosenSub.id}:rot${angleDeg}`
          );
        }
      }

      // ----------------------------------------------------------------------
      // LOẠI 2A: BIẾN THỂ MẠCH QUẶNG KIỂU MINECRAFT (ORE VEIN CLUSTER 3D)
      // ----------------------------------------------------------------------
      else if (varDef.category === 'ore_cave' && varDef.subMode === 'ore_vein') {
        const subTypes = Array.isArray(varDef.subTypes) ? varDef.subTypes : [];
        for (let sIdx = 0; sIdx < subTypes.length; sIdx++) {
          const st = subTypes[sIdx];
          if (!st || !st.blockId) continue;
          const veinsCount = Math.max(1, Math.min(8, Number(st.veinsPerChunk) || 2));
          const veinSize = Math.max(1, Math.min(6, Number(st.veinSize) || 3));
          const yMin = Math.max(1, Math.min(maxRegH - 2, Number(st.yMin) || 2));
          const yMax = Math.max(yMin, Math.min(maxRegH - 2, Number(st.yMax) || 12));

          for (let v = 0; v < veinsCount; v++) {
            const rng = createSeededRNG(seedStr, `var_vein|${cx}|${cz}|${biome.id}|${varDef.id}|${st.id || sIdx}|${v}`);
            let curLx = Math.floor(rng() * CHUNK_SIZE);
            let curLz = Math.floor(rng() * CHUNK_SIZE);
            const surfAtVein = surfaceHeights[`${curLx},${curLz}`] || 3;
            // Mạch quặng có thể nằm trong lòng núi hoặc lộ thiên ngay trên sườn núi
            const maxAllowedY = Math.min(yMax, surfAtVein + 1);
            const minAllowedY = Math.min(yMin, maxAllowedY);
            let curY = minAllowedY + Math.floor(rng() * Math.max(1, maxAllowedY - minAllowedY + 1));

            // Xoay hướng phát triển của mạch quặng theo Seed
            const dirs = [
              [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]
            ];

            for (let step = 0; step < veinSize; step++) {
              if (curLx >= 0 && curLx < CHUNK_SIZE && curLz >= 0 && curLz < CHUNK_SIZE && curY >= 1 && curY < maxRegH) {
                if (getZoneAtBlock(seedStr, wxStart + curLx, wzStart + curLz, registry).region.id !== biome.id) break;
                // Không đè lên nhà trú ẩn ở giữa chunk (0,0)
                if (!(cx === 0 && cz === 0 && curLx >= 2 && curLx <= 4 && curLz >= 2 && curLz <= 4)) {
                  const wx = wxStart + curLx;
                  const wz = wzStart + curLz;
                  blocks.set(`${wx},${curY},${wz}`, {
                    blockId: st.blockId,
                    naturalResource: true,
                    sourceRegionId: biome.id,
                    variantMeta: `${varDef.id}:${st.id}`,
                    originZ: dominantOriginZ
                  });
                }
              }
              const d = dirs[Math.floor(rng() * dirs.length)];
              curLx += d[0];
              curY = Math.max(1, Math.min(maxAllowedY, curY + d[1]));
              curLz += d[2];
            }
          }
        }
      }

      // ----------------------------------------------------------------------
      // LOẠI 2B: BIẾN THỂ HANG ĐỘNG (TỪ MẶT ĐẤT ĐI XUỐNG HOẶC ĐI NGANG VÀO NÚI)
      // ----------------------------------------------------------------------
      else if (varDef.category === 'ore_cave' && varDef.subMode === 'cave_carve') {
        const zoneSite = getZoneAtBlock(seedStr, wxStart + 4, wzStart + 4, registry);
        if (cx !== Math.floor(zoneSite.centerX / CHUNK_SIZE) || cz !== Math.floor(zoneSite.centerZ / CHUNK_SIZE)) continue;
        const rng = createSeededRNG(seedStr, `var_cave|${cx}|${cz}|${biome.id}|${varDef.id}`);
        const chance = varDef.spawnChance !== undefined ? Number(varDef.spawnChance) : 0.75;
        if (rng() > chance) continue;
        // Không đục hang ngay dưới sàn nhà trú ẩn chính tại (0,0)
        const chosenCave = pickWeightedSubType(varDef.subTypes, rng);
        if (!chosenCave) continue;

        const angles = [0, 90, 180, 270];
        const angleDeg = angles[Math.floor(rng() * 4) % 4];
        const radRad = (angleDeg * Math.PI) / 180;
        const dirX = Math.round(Math.cos(radRad));
        const dirZ = Math.round(Math.sin(radRad));

        let cLx = cx === 0 && cz === 0 ? 6 : (2 + Math.floor(rng() * 4));
        let cLz = cx === 0 && cz === 0 ? 6 : (2 + Math.floor(rng() * 4));
        const startSurfY = surfaceHeights[`${cLx},${cLz}`] || 4;
        let cY = chosenCave.caveDirection === 'horizontal'
          ? Math.max(2, startSurfY - 1) // Đi ngang vào sườn núi
          : startSurfY;                // Từ trên mặt đất đi xiên xuống lòng đất

        const steps = Math.max(3, Math.min(10, Number(chosenCave.lengthSteps) || 6));
        const exposeOre = chosenCave.exposeOreBlockId || 'blk_coal_ore';

        for (let s = 0; s < steps; s++) {
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = 0; dy <= 1; dy++) {
              for (let dz = -1; dz <= 1; dz++) {
                if (Math.abs(dx) + Math.abs(dz) > 1) continue;
                const tx = cLx + dx;
                const ty = cY + dy;
                const tz = cLz + dz;
                if (tx < 0 || tx >= CHUNK_SIZE || tz < 0 || tz >= CHUNK_SIZE || ty <= 1 || ty >= maxRegH) continue;
                if (cx === 0 && cz === 0 && tx >= 2 && tx <= 4 && tz >= 2 && tz <= 4) continue;
                const wx = wxStart + tx;
                const wz = wzStart + tz;
                // Đục rỗng lòng hang động (xóa đất/đá để người chơi đi từ mặt đất xuống hoặc đi ngang vào)
                blocks.delete(`${wx},${ty},${wz}`);
              }
            }
          }
          // Đặt mạch quặng lộ ra bên vách hang để người chơi cầm Cúp vào hang đào quặng!
          const wallLx = Math.max(0, Math.min(CHUNK_SIZE - 1, cLx + (dirZ !== 0 ? 1 : 0)));
          const wallLz = Math.max(0, Math.min(CHUNK_SIZE - 1, cLz + (dirX !== 0 ? 1 : 0)));
          if (cY >= 1 && cY < maxRegH) {
            const wallKey = `${wxStart + wallLx},${cY},${wzStart + wallLz}`;
            if (blocks.has(wallKey)) blocks.set(wallKey, {
              blockId: exposeOre,
              naturalResource: true,
              sourceRegionId: biome.id,
              variantMeta: `${varDef.id}:${chosenCave.id}:cave_wall_ore`,
              originZ: dominantOriginZ
            });
          }

          cLx = Math.max(1, Math.min(CHUNK_SIZE - 2, cLx + dirX));
          cLz = Math.max(1, Math.min(CHUNK_SIZE - 2, cLz + dirZ));
          if (chosenCave.caveDirection === 'top_down') {
            cY = Math.max(1, cY - 1);
          } else {
            // Đi ngang vào lòng núi
            if (s % 2 === 1) cY = Math.max(1, cY - 1);
          }
        }
      }
    }
  }

  // ==========================================================================
  // 8. SINH ĐỊA HÌNH KHU 8×8 TỪ SEED (TỰ ĐIỀU CHỈNH ĐỘ CAO NÚI + HỒ NƯỚC + BIẾN THỂ)
  // ==========================================================================
  function generateChunkData(seedStr, cx, cz, registry, worldSave = null) {
    const layers = getOverlappingRegionsForChunk(seedStr, cx, cz, registry);
    const dominantLayer = layers[layers.length - 1] || {
      regionId: 'reg_shelter',
      region: DEFAULT_REGIONS.reg_shelter,
      originZ: 10,
      tier: 'base_terrain'
    };
    const biome = dominantLayer.region || DEFAULT_REGIONS.reg_shelter;
    const maxRegH = Math.min(MAX_HEIGHT, Math.max(4, Number(biome.maxHeight) || MAX_HEIGHT));
    const waterLevel = biome.waterLevel !== undefined ? Number(biome.waterLevel) : DEFAULT_WATER_LEVEL;

    const blocks = new Map();
    const surfaceHeights = {};
    const columnRegions = {};
    const wxStart = cx * CHUNK_SIZE;
    const wzStart = cz * CHUNK_SIZE;

    const playerMods = (worldSave && worldSave.playerMods) || {};
    const harvestedMap = (worldSave && worldSave.harvestedResources) || {};

    // Bước 1: Tạo địa hình tự động điều chỉnh độ cao tạo núi mượt giữa các Khu 8x8 + Lấp Nước (blk_water) ở vùng trũng
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        const wx = wxStart + lx;
        const wz = wzStart + lz;
        const columnZone = getZoneAtBlock(seedStr, wx, wz, registry);
        const columnBiome = columnZone.region;
        const columnWater = Number(columnBiome.waterLevel ?? DEFAULT_WATER_LEVEL);
        columnRegions[`${lx},${lz}`] = columnBiome;
        const surfY = computeSeamlessSurfaceHeightAt(seedStr, wx, wz, columnBiome, MAX_HEIGHT, registry, columnZone);
        surfaceHeights[`${lx},${lz}`] = surfY;

        blocks.set(`${wx},0,${wz}`, {
          blockId: 'blk_bedrock',
          naturalResource: false,
          sourceRegionId: columnBiome.id,
          originZ: columnBiome.originZ
        });

        for (let y = 1; y <= surfY; y++) {
          let bId = 'blk_dirt';
          if (y === surfY) {
            if (columnBiome.biomeType === 'snow') bId = 'blk_snow';
            else if (columnBiome.biomeType === 'swamp') bId = 'blk_mud';
            else if (columnBiome.biomeType === 'cherry') bId = 'blk_cherry_grass';
            else if (surfY >= 9 && columnBiome.biomeType === 'ore_hills') {
              bId = 'blk_stone'; // Sườn núi đá cao
            } else if (surfY < columnWater) {
              bId = 'blk_dirt';  // Đáy hồ nước
            } else {
              bId = 'blk_grass';
            }
          } else if (y < surfY - 1) {
            bId = 'blk_stone';
          }
          blocks.set(`${wx},${y},${wz}`, {
            blockId: bId,
            naturalResource: false,
            sourceRegionId: columnBiome.id,
            originZ: columnBiome.originZ
          });
        }

        // Nếu độ cao mặt đất thấp hơn hoặc bằng waterLevel tại vùng trũng -> Lấp Nước (blk_water)
        if (surfY < columnWater) {
          for (let wy = surfY + 1; wy <= columnWater; wy++) {
            blocks.set(`${wx},${wy},${wz}`, {
              blockId: 'blk_water',
              naturalResource: false,
              sourceRegionId: columnBiome.id,
              originZ: columnBiome.originZ
            });
          }
        }
      }
    }

    // Tạo một mạch suối/hồ nước nhỏ ở góc Khu khởi đầu (0,0) tại (lx=0, lz=6..7) để người chơi thấy Nước ngay khi vào game
    if (cx === 0 && cz === 0 && waterLevel >= 2) {
      const pondCoords = [[0, 6], [0, 7], [1, 7]];
      for (const [plx, plz] of pondCoords) {
        const pwx = wxStart + plx;
        const pwz = wzStart + plz;
        const topY = surfaceHeights[`${plx},${plz}`] || 3;
        for (let y = 2; y <= topY; y++) {
          blocks.delete(`${pwx},${y},${pwz}`);
        }
        blocks.set(`${pwx},2,${pwz}`, {
          blockId: 'blk_water',
          naturalResource: false,
          sourceRegionId: biome.id,
          originZ: dominantLayer.originZ
        });
        surfaceHeights[`${plx},${plz}`] = 2;
      }
    }

    // Bước 2: Đặt tài nguyên thiết yếu tại Khu khởi đầu (0,0) để người chơi dùng Rìu chặt cây + nhặt Đá Cuội chế tạo Cúp đào Quặng
    if (cx === 0 && cz === 0 && biome.guaranteedStarterResources) {
      const starterNodes = [
        { lx: 1, lz: 6, type: 'tree_1', angle: 0 },
        { lx: 6, lz: 1, type: 'tree_2', angle: 90 },
        { lx: 5, lz: 5, type: 'pebble' },
        { lx: 6, lz: 5, type: 'pebble' },
        { lx: 5, lz: 6, type: 'pebble' },
        { lx: 6, lz: 6, type: 'ore_vein' },
        { lx: 1, lz: 4, type: 'ore_iron' }
      ];
      const structs = (registry && registry.structures) || DEFAULT_STRUCTURES;
      for (const node of starterNodes) {
        const wx = wxStart + node.lx;
        const wz = wzStart + node.lz;
        const sy = surfaceHeights[`${node.lx},${node.lz}`] + 1;
        if (node.type === 'tree_1') {
          stampStructureWithRotation(
            structs.str_tree_oak_1 || DEFAULT_STRUCTURES.str_tree_oak_1,
            node.lx, node.lz - 1, node.angle, 'blk_dirt',
            sy - 1, surfaceHeights, wxStart, wzStart, maxRegH, biome.id, dominantLayer.originZ, blocks, 'starter_tree_1'
          );
        } else if (node.type === 'tree_2') {
          stampStructureWithRotation(
            structs.str_tree_pine_2 || DEFAULT_STRUCTURES.str_tree_pine_2,
            node.lx - 1, node.lz - 1, node.angle, 'blk_dirt',
            sy - 1, surfaceHeights, wxStart, wzStart, maxRegH, biome.id, dominantLayer.originZ, blocks, 'starter_tree_2'
          );
        } else if (node.type === 'pebble') {
          blocks.set(`${wx},${sy},${wz}`, { blockId: 'blk_pebble', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
        } else if (node.type === 'ore_vein') {
          blocks.set(`${wx},${sy},${wz}`, { blockId: 'blk_coal_ore', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
          blocks.set(`${wx},${sy + 1},${wz}`, { blockId: 'blk_coal_ore', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
        } else if (node.type === 'ore_iron') {
          blocks.set(`${wx},${sy},${wz}`, { blockId: 'blk_iron_ore', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
        }
      }
    }

    // Rải Đá Cuội nhặt được (blk_pebble) và Quặng lộ thiên trên mặt đất theo Seed
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        if (cx === 0 && cz === 0 && lx >= 1 && lx <= 6 && lz >= 1 && lz <= 6) continue;
        const wx = wxStart + lx;
        const wz = wzStart + lz;
        const surfY = surfaceHeights[`${lx},${lz}`];
        const localBiome = columnRegions[`${lx},${lz}`];
        const localWater = Number(localBiome.waterLevel ?? DEFAULT_WATER_LEVEL);
        if (surfY <= localWater && blocks.get(`${wx},${localWater},${wz}`)?.blockId === 'blk_water') continue;

        const sy = surfY + 1;
        const rRoll = coordHashFloat(seedStr, wx, wz, 2, 'res_roll');
        const subRoll = coordHashFloat(seedStr, wx, wz, 3, 'res_sub');

        const pebbleCut = Number(localBiome.pebbleDensity ?? localBiome.rockDensity) || 0.12;
        const oreCut = pebbleCut + (Number(localBiome.oreDensity) || 0.06);

        if (rRoll < pebbleCut) {
          blocks.set(`${wx},${sy},${wz}`, {
            blockId: 'blk_pebble',
            naturalResource: true,
            sourceRegionId: localBiome.id,
            originZ: localBiome.originZ
          });
        } else if (rRoll < oreCut) {
          let oreId = 'blk_coal_ore';
          if (subRoll > 0.80) oreId = 'blk_gold_ore';
          else if (subRoll > 0.40) oreId = 'blk_iron_ore';
          blocks.set(`${wx},${sy},${wz}`, {
            blockId: oreId,
            naturalResource: true,
            sourceRegionId: localBiome.id,
            originZ: localBiome.originZ
          });
        }
      }
    }

    // Bước 2.5: Áp dụng Quy Tắc Scatter Theo Dải Y
    if (Array.isArray(biome.scatterRules)) {
      for (let rIdx = 0; rIdx < biome.scatterRules.length; rIdx++) {
        const rule = biome.scatterRules[rIdx];
        if (!rule || !rule.blockId) continue;
        const placements = generateDeterministicScatterPositions(seedStr, cx, cz, biome.id, rIdx, rule, maxRegH);
        for (const p of placements) {
          const wx = wxStart + p.lx;
          const columnBiome = columnRegions[`${p.lx},${p.lz}`];
          if (columnBiome.id !== biome.id) continue;
          const wy = p.blockId === 'blk_pebble' ? surfaceHeights[`${p.lx},${p.lz}`] + 1 : p.ly;
          const wz = wzStart + p.lz;
          if (wy <= 0 || wy >= maxRegH) continue;
          const wKey = `${wx},${wy},${wz}`;
          if (p.blockId !== 'blk_pebble' && blocks.get(wKey)?.blockId !== 'blk_stone') continue;
          if (p.blockId === 'blk_pebble' && blocks.has(wKey)) continue;
          if (p.blockId === VOID_CELL) {
            blocks.delete(wKey);
          } else {
            blocks.set(wKey, {
              blockId: p.blockId,
              naturalResource: true,
              sourceRegionId: biome.id,
              scatterRuleId: rule.id || `rule_${rIdx}`,
              originZ: dominantLayer.originZ
            });
          }
        }
      }
    }

    // Bước 3: Áp dụng Biến Thể 1 (Định hình đa loại + xoay góc: 3 loại Cây, Công trình...) & Biến Thể 2 (Mạch Quặng Minecraft + Hang Động từ mặt đất xuống / đi ngang vào)
    applyRegionVariantsToChunk(seedStr, cx, cz, biome, dominantLayer.originZ, surfaceHeights, blocks, registry);

    // Bước 3.2: Áp dụng các mẫu khu vực chồng lấn (Tầng 2 seed_template & Tầng 3 admin_fixed) theo originZ
    const templateLayers = layers.filter(l => l.tier !== 'base_terrain').map(l => ({
      regionId: l.regionId,
      tier: l.tier,
      originZ: l.originZ,
      offsetX: l.offsetX || 0,
      offsetY: surfaceHeights['3,3'] || 3,
      offsetZ: l.offsetZ || 0,
      voxels: (l.region && l.region.voxels) || {}
    }));

    const resolvedStamp = resolveRegionOverlapPreview(templateLayers);
    for (const cell of Object.values(resolvedStamp.cells)) {
      if (cell.x < 0 || cell.x >= CHUNK_SIZE || cell.z < 0 || cell.z >= CHUNK_SIZE) continue;
      const wx = wxStart + cell.x;
      const wy = cell.y;
      const wz = wzStart + cell.z;
      if (wy <= 0 || wy >= maxRegH) continue;
      const wKey = `${wx},${wy},${wz}`;

      if (cell.isVoidCarved || cell.blockId === null) {
        blocks.delete(wKey);
      } else {
        blocks.set(wKey, {
          blockId: cell.blockId,
          naturalResource: true,
          sourceRegionId: cell.winningRegionId,
          originZ: cell.winningOriginZ
        });
      }
    }

    // Bước 3.5: Áp dụng Công Trình Biến Thể riêng của Khu Vực (Nhà trú ẩn có cửa VOID & móng gạch)
    applyStructureVariantsToChunk(seedStr, cx, cz, biome, dominantLayer.originZ, surfaceHeights, blocks, registry);

    // Bước 4 (Ưu tiên cao nhất - Tầng 4): Thay đổi đã lưu của người chơi (playerMods & harvestedResources)
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        const wx = wxStart + lx;
        const wz = wzStart + lz;
        for (let wy = 1; wy < MAX_HEIGHT; wy++) {
          const wKey = `${wx},${wy},${wz}`;
          if (harvestedMap[wKey] && (!playerMods[wKey])) {
            blocks.delete(wKey);
          }
          if (Object.prototype.hasOwnProperty.call(playerMods, wKey)) {
            const modVal = playerMods[wKey];
            if (modVal === null || modVal === VOID_CELL) {
              blocks.delete(wKey);
            } else {
              blocks.set(wKey, {
                blockId: modVal,
                naturalResource: false,
                playerPlaced: true,
                sourceRegionId: 'player',
                originZ: 999999
              });
            }
          }
        }
      }
    }

    return {
      cx,
      cz,
      dominantRegionId: biome.id,
      dominantRegionName: biome.name,
      originZ: dominantLayer.originZ,
      waterLevel,
      zoneId: getZoneAtBlock(seedStr, wxStart + 3.5, wzStart + 3.5, registry).id,
      landform: getLandformAtBlock(seedStr, wxStart + 3.5, wzStart + 3.5, biome),
      surfaceHeights,
      layers,
      blocks
    };
  }

  // ==========================================================================
  // 9. KIỂM TRA ĐIỀU KIỆN KHAI THÁC (KHÔNG ĐÀO ĐẤT/ĐÁ NỀN, QUẶNG CẦN CÚP)
  //    & CÔNG THỨC THỜI GIAN ĐẬP KHỐI THEO ĐỘ CỨNG + 4 MỨC ĐỘ VỠ
  // ==========================================================================
  function canHarvestBlockWithTool(blockDef, toolItemDef = null) {
    if (!blockDef) {
      return { allowed: false, reason: 'Khối không xác định.' };
    }
    if (blockDef.isLiquid || blockDef.id === 'blk_water') {
      return { allowed: false, reason: 'Không thể đập khối Nước!' };
    }
    if (blockDef.breakable === false || blockDef.id === 'blk_bedrock') {
      return {
        allowed: false,
        reason: `Không thể phá khối ${blockDef.name}.`
      };
    }
    if (blockDef.requiresPickaxe || blockDef.category === 'ore') {
      const hasPickaxe = Boolean(toolItemDef && toolItemDef.toolClass === 'pickaxe');
      if (!hasPickaxe) {
        return {
          allowed: false,
          reason: `Muốn đào ${blockDef.name} cần cầm Cúp. Chặt cây, nhặt Đá Cuội rồi chế Cúp trong Bàn Chế Tạo (E).`
        };
      }
    }
    return { allowed: true };
  }

  function getRequiredBreakDurationSec(blockDef, toolItemDef = null, rules = DEFAULT_SPAWN_RULES) {
    if (!blockDef || blockDef.breakable === false) return Infinity;
    const hardness = Math.max(1, Number(blockDef.hardness) || 1);
    const baseSec = Number(rules.baseBreakTimeSec) || 0.5;
    const perHardnessSec = Number(rules.hardnessBreakFactorSec) || 0.25;
    const rawTime = baseSec + (hardness - 1) * perHardnessSec;
    const miningPower = (toolItemDef && Number(toolItemDef.miningPower)) ? Number(toolItemDef.miningPower) : 1;
    const speedFactor = 1 + Math.max(0, miningPower - 1) * 0.22;
    return Number(Math.max(0.45, rawTime / speedFactor).toFixed(2));
  }

  function getBlockCrackStage(progressRatio) {
    const r = Number(progressRatio) || 0;
    if (r >= 1.0) return 4;
    if (r >= 0.75) return 3;
    if (r >= 0.50) return 2;
    if (r >= 0.25) return 1;
    return 0;
  }

  // ==========================================================================
  // 10. CÔNG THỨC XP, CẤP ĐỘ VÀ ĐÊM ZOMBIE CÓ GIỚI HẠN TRÊN
  // ==========================================================================
  function getXpThresholdForLevel(level, rules = DEFAULT_SPAWN_RULES) {
    const L = Math.max(1, Math.floor(Number(level) || 1));
    return (Number(rules.xpBaseThreshold) || 40) + (L - 1) * (Number(rules.xpThresholdGrowth) || 30);
  }

  function grantPlayerXp(worldSave, amount, reason = '', rules = DEFAULT_SPAWN_RULES) {
    const gain = Math.max(0, Math.floor(Number(amount) || 0));
    if (gain <= 0) return { leveledUp: false, xpGained: 0, expansions: [] };

    worldSave.player.xp = (Number(worldSave.player.xp) || 0) + gain;
    const expansions = [];
    let leveledUp = false;

    while (worldSave.player.xp >= getXpThresholdForLevel(worldSave.player.level, rules)) {
      const threshold = getXpThresholdForLevel(worldSave.player.level, rules);
      worldSave.player.xp -= threshold;
      const oldLevel = worldSave.player.level;
      worldSave.player.level += 1;
      leveledUp = true;
      expansions.push(getLevelExpansionDiff(oldLevel, worldSave.player.level, rules.w0, rules.h0));
    }

    return {
      leveledUp,
      xpGained: gain,
      reason,
      newLevel: worldSave.player.level,
      currentXp: worldSave.player.xp,
      nextThreshold: getXpThresholdForLevel(worldSave.player.level, rules),
      expansions
    };
  }

  function getZombieNightWaveStats(nightsSurvived, rules = DEFAULT_SPAWN_RULES, biomeHazardMult = 1.0) {
    const n = Math.max(0, Math.floor(Number(nightsSurvived) || 0));
    const rawMax = (Number(rules.baseMaxZombies) || 4) + n * (Number(rules.zombiesPerNightAdd) || 2);
    const maxZombies = Math.min(Number(rules.hardCapMaxZombies) || 18, Math.max(1, Math.round(rawMax * biomeHazardMult)));

    const rawInterval = (Number(rules.baseSpawnIntervalSec) || 5.0) / (1 + n * 0.18 * biomeHazardMult);
    const spawnIntervalSec = Math.max(Number(rules.minSpawnIntervalSec) || 1.6, Number(rawInterval.toFixed(2)));

    const hpMult = Math.min(Number(rules.maxHpMultiplier) || 3.5, 1 + n * (Number(rules.hpScalePerNight) || 0.18));
    const dmgMult = Math.min(Number(rules.maxDmgMultiplier) || 3.0, 1 + n * (Number(rules.dmgScalePerNight) || 0.14));
    const speedMult = Math.min(Number(rules.maxSpeedMultiplier) || 1.55, 1 + n * (Number(rules.speedScalePerNight) || 0.05));

    return {
      nightsSurvived: n,
      maxZombies,
      spawnIntervalSec,
      hpMultiplier: Number(hpMult.toFixed(2)),
      damageMultiplier: Number(dmgMult.toFixed(2)),
      speedMultiplier: Number(speedMult.toFixed(2)),
      daylightPolicy: rules.daylightZombiePolicy || 'burn_despawn'
    };
  }

  // ==========================================================================
  // 11. QUẢN LÝ BẢN LƯU THẾ GIỚI (DELTA WORLD SAVE & JSON IMPORT/EXPORT)
  // ==========================================================================
  function createNewWorldSave({ name, seed } = {}) {
    const cleanSeed = (seed && String(seed).trim()) ? String(seed).trim() : ('SEED-' + Math.floor(Date.now() % 1000000));
    const id = 'w_' + Date.now() + '_' + (xmur3(cleanSeed)() % 10000);
    return {
      version: DATA_VERSION,
      mapAlgoVersion: MAP_ALGO_VERSION,
      id,
      name: (name && String(name).trim()) ? String(name).trim() : ('Thế Giới ' + cleanSeed),
      seed: cleanSeed,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      timeOfDaySec: 12,
      isNight: false,
      nightsSurvived: 0,
      currentDayCount: 1,
      player: {
        level: 1,
        xp: 0,
        health: 100,
        maxHealth: 100,
        pos: [3.5, 6.0, 0.8],
        yaw: 0,
        pitch: -0.25,
        selectedSlot: 0,
        inventory: deepClone(DEFAULT_STARTER_INVENTORY),
        stats: {
          zombiesKilled: 0,
          blocksMined: 0,
          blocksPlaced: 0
        }
      },
      playerMods: {},
      harvestedResources: {}
    };
  }

  function listWorldSummaries() {
    const raw = safeLocalStorageGet(STORAGE_KEYS.WORLDS_INDEX);
    let list = [];
    if (raw) {
      try {
        list = JSON.parse(raw);
      } catch (e) {
        list = [];
      }
    }
    return Array.isArray(list) ? list : [];
  }

  function saveWorld(worldSave) {
    if (!worldSave || !worldSave.id) {
      return { ok: false, error: 'Bản lưu thế giới thiếu ID.' };
    }
    worldSave.updatedAt = new Date().toISOString();
    worldSave.version = DATA_VERSION;
    worldSave.mapAlgoVersion = MAP_ALGO_VERSION;

    const key = STORAGE_KEYS.WORLD_PREFIX + worldSave.id;
    const serialized = JSON.stringify(worldSave);
    const res = safeLocalStorageSet(key, serialized);
    if (!res.ok) return res;

    const summaries = listWorldSummaries().filter(w => w.id !== worldSave.id);
    summaries.unshift({
      id: worldSave.id,
      name: worldSave.name,
      seed: worldSave.seed,
      level: worldSave.player ? worldSave.player.level : 1,
      xp: worldSave.player ? worldSave.player.xp : 0,
      nightsSurvived: worldSave.nightsSurvived || 0,
      modsCount: Object.keys(worldSave.playerMods || {}).length,
      harvestedCount: Object.keys(worldSave.harvestedResources || {}).length,
      updatedAt: worldSave.updatedAt,
      byteSize: serialized.length * 2
    });
    const idxRes = safeLocalStorageSet(STORAGE_KEYS.WORLDS_INDEX, JSON.stringify(summaries));
    if (!idxRes.ok) return idxRes;

    return { ok: true, world: worldSave, byteSize: serialized.length * 2 };
  }

  function loadWorld(worldId) {
    if (!worldId) return null;
    const raw = safeLocalStorageGet(STORAGE_KEYS.WORLD_PREFIX + worldId);
    if (!raw) return null;
    try {
      const w = JSON.parse(raw);
      if (w && w.mapAlgoVersion && w.mapAlgoVersion !== MAP_ALGO_VERSION) {
        w._needsMapUpgrade = true;
      }
      // Đảm bảo bản lưu cũ nếu chưa có Rìu khởi đầu thì vẫn hoạt động trơn tru
      if (w && w.player && Array.isArray(w.player.inventory) && w.player.inventory.length === 0) {
        w.player.inventory = deepClone(DEFAULT_STARTER_INVENTORY);
      }
      return w;
    } catch (e) {
      return null;
    }
  }

  function deleteWorld(worldId) {
    safeLocalStorageRemove(STORAGE_KEYS.WORLD_PREFIX + worldId);
    const summaries = listWorldSummaries().filter(w => w.id !== worldId);
    safeLocalStorageSet(STORAGE_KEYS.WORLDS_INDEX, JSON.stringify(summaries));
    const active = getActiveWorldId();
    if (active === worldId) {
      safeLocalStorageRemove(STORAGE_KEYS.ACTIVE_WORLD_ID);
    }
    return true;
  }

  function setActiveWorldId(worldId) {
    return safeLocalStorageSet(STORAGE_KEYS.ACTIVE_WORLD_ID, String(worldId));
  }

  function getActiveWorldId() {
    return safeLocalStorageGet(STORAGE_KEYS.ACTIVE_WORLD_ID);
  }

  // Khai thác khối: điều kiện công cụ và delta phá khối gọn nhẹ.
  function recordBlockHarvest(worldSave, chunkBlocksMap, wx, wy, wz, registry, activeToolDef = undefined) {
    const key = `${wx},${wy},${wz}`;
    const cell = chunkBlocksMap.get(key);
    if (!cell) return { success: false, error: 'Không có khối tại vị trí này.' };

    const blockDef = (registry.blocks && registry.blocks[cell.blockId]) || DEFAULT_BLOCKS[cell.blockId];
    if (!blockDef) {
      return { success: false, error: 'Khối không hợp lệ.' };
    }

    // Xác định công cụ người chơi đang cầm trên tay nếu chưa truyền vào
    let toolDef = activeToolDef;
    if (toolDef === undefined && worldSave && worldSave.player && Array.isArray(worldSave.player.inventory)) {
      const slot = worldSave.player.inventory[worldSave.player.selectedSlot || 0];
      const itemsCat = (registry && registry.items) || DEFAULT_ITEMS;
      toolDef = slot ? itemsCat[slot.itemId] : null;
    }

    // Khối tự đặt tháo dỡ được; đá và quặng tự nhiên đòi đúng công cụ.
    if (!cell.playerPlaced) {
      const check = canHarvestBlockWithTool(blockDef, toolDef);
      if (!check.allowed) {
        return { success: false, error: check.reason };
      }
    } else if (blockDef.breakable === false) {
      return { success: false, error: 'Khối này không thể phá hủy.' };
    }

    const wasAlreadyHarvested = Boolean(worldSave.harvestedResources[key]);
    const isPlayerPlaced = Boolean(cell.playerPlaced);
    const isNatural = Boolean(cell.naturalResource) && !isPlayerPlaced && !wasAlreadyHarvested;

    worldSave.playerMods[key] = null;
    chunkBlocksMap.delete(key);
    worldSave.player.stats.blocksMined = (worldSave.player.stats.blocksMined || 0) + 1;

    if (blockDef.dropItem) {
      addItemToInventory(worldSave.player.inventory, blockDef.dropItem, 1);
    }

    let xpResult = { leveledUp: false, xpGained: 0, expansions: [] };
    if (isNatural && (Number(blockDef.xpReward) || 0) > 0) {
      // playerMods[key] = null đã ghi nhận vĩnh viễn khối bị khai thác;
      // không lặp lại cùng tọa độ ở harvestedResources cho bản lưu mới.
      xpResult = grantPlayerXp(worldSave, blockDef.xpReward, `Khai thác ${blockDef.name}`, registry.spawnRules);
    }

    return {
      success: true,
      blockId: cell.blockId,
      blockName: blockDef.name,
      dropItem: blockDef.dropItem,
      isNaturalXpGranted: isNatural && xpResult.xpGained > 0,
      xpResult
    };
  }

  function recordBlockPlacement(worldSave, chunkBlocksMap, wx, wy, wz, blockId) {
    if (!Number.isInteger(wy) || wy <= 0 || wy >= MAX_HEIGHT) return { success: false, error: 'Vượt quá độ cao xây dựng.' };
    const key = `${wx},${wy},${wz}`;
    const existing = chunkBlocksMap.get(key);
    // Cho phép đặt khối đè lên khối Nước (blk_water) nhưng không đè lên khối rắn khác
    if (existing && existing.blockId !== 'blk_water') {
      return { success: false, error: 'Vị trí này đã có khối.' };
    }
    worldSave.playerMods[key] = blockId;
    chunkBlocksMap.set(key, {
      blockId,
      naturalResource: false,
      playerPlaced: true,
      sourceRegionId: 'player',
      originZ: 999999
    });
    worldSave.player.stats.blocksPlaced = (worldSave.player.stats.blocksPlaced || 0) + 1;
    return { success: true, key, blockId };
  }

  function addItemToInventory(inventory, itemId, count = 1) {
    const existing = inventory.find(s => s.itemId === itemId);
    if (existing) {
      existing.count += count;
    } else {
      inventory.push({ itemId, count });
    }
  }

  function consumeItemFromInventory(inventory, itemId, count = 1) {
    const idx = inventory.findIndex(s => s.itemId === itemId);
    if (idx < 0 || inventory[idx].count < count) return false;
    inventory[idx].count -= count;
    if (inventory[idx].count <= 0) {
      inventory.splice(idx, 1);
    }
    return true;
  }

  function exportBundleJSON(worldId = null) {
    const adminDelta = loadAdminDelta();
    const worlds = [];
    if (worldId) {
      const w = loadWorld(worldId);
      if (w) worlds.push(w);
    } else {
      for (const s of listWorldSummaries()) {
        const w = loadWorld(s.id);
        if (w) worlds.push(w);
      }
    }
    return JSON.stringify(
      {
        bundleType: 'VZ3D_SAVE_BUNDLE',
        version: DATA_VERSION,
        mapAlgoVersion: MAP_ALGO_VERSION,
        exportedAt: new Date().toISOString(),
        adminDelta,
        worlds
      },
      null,
      2
    );
  }

  function importBundleJSON(jsonStr) {
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      return { ok: false, error: 'Tệp JSON không đúng cú pháp: ' + e.message };
    }
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Dữ liệu JSON trống hoặc không hợp lệ.' };
    }
    if (parsed.exportType === 'VZ3D_FULL_MERGED_DEFAULTS_FOR_CODE_UPGRADE') {
      return importAdminFullOrDeltaJSON(jsonStr);
    }
    if (parsed.bundleType === 'VZ3D_SAVE_BUNDLE') {
      if (parsed.adminDelta) {
        const admRes = saveAdminDelta(parsed.adminDelta);
        if (!admRes.ok) return admRes;
      }
      let importedCount = 0;
      if (Array.isArray(parsed.worlds)) {
        for (const w of parsed.worlds) {
          if (w && w.id && w.seed) {
            const wRes = saveWorld(w);
            if (!wRes.ok) return wRes;
            importedCount++;
          }
        }
      }
      return { ok: true, importedWorlds: importedCount, version: parsed.version || DATA_VERSION };
    } else if (parsed.id && parsed.seed && parsed.player) {
      const wRes = saveWorld(parsed);
      if (!wRes.ok) return wRes;
      return { ok: true, importedWorlds: 1, version: parsed.version || DATA_VERSION };
    }
    return { ok: false, error: 'Không nhận diện được cấu trúc JSON.' };
  }

  function estimateLocalStorageUsage() {
    let totalBytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('vz3d_')) {
          const v = localStorage.getItem(k) || '';
          totalBytes += (k.length + v.length) * 2;
        }
      }
    } catch (e) {
      // ignore
    }
    return totalBytes;
  }

  global.VZCore = {
    DATA_VERSION,
    MAP_ALGO_VERSION,
    STORAGE_KEYS,
    VOID_CELL,
    CHUNK_SIZE,
    MAX_HEIGHT,
    DEFAULT_W0,
    DEFAULT_H0,
    DEFAULT_WATER_LEVEL,
    DEFAULT_BLOCKS,
    DEFAULT_STRUCTURES,
    DEFAULT_VARIANTS,
    DEFAULT_REGIONS,
    DEFAULT_REGION_PLACEMENTS,
    DEFAULT_RIGS,
    DEFAULT_ITEMS,
    DEFAULT_SPAWN_RULES,
    DEFAULT_STARTER_INVENTORY,
    DEFAULT_RECIPES,
    xmur3,
    mulberry32,
    createSeededRNG,
    coordHashFloat,
    smoothNoise2D,
    rotateVoxelCoord,
    computeObjectDiff,
    createEmptyAdminDelta,
    loadAdminDelta,
    saveAdminDelta,
    getEffectiveRegistry,
    saveAdminEntityOverride,
    setAdminEntityDisabled,
    exportAdminFullCatalogJSON,
    importAdminFullOrDeltaJSON,
    validateRigDefinition,
    getMapDimensionsForLevel,
    isChunkUnlocked,
    isWorldPosUnlocked,
    getLevelExpansionDiff,
    compareRegionPriority,
    selectBiomeRegionForChunk,
    getZoneAtBlock,
    getLandformAtBlock,
    getRawChunkTargetElevation,
    getSmoothedChunkElevation,
    computeSeamlessSurfaceHeightAt,
    getOverlappingRegionsForChunk,
    resolveRegionOverlapPreview,
    generateDeterministicScatterPositions,
    stampStructureWithRotation,
    applyStructureVariantsToChunk,
    applyRegionVariantsToChunk,
    generateChunkData,
    canHarvestBlockWithTool,
    getRequiredBreakDurationSec,
    getBlockCrackStage,
    getXpThresholdForLevel,
    grantPlayerXp,
    getZombieNightWaveStats,
    createNewWorldSave,
    listWorldSummaries,
    saveWorld,
    loadWorld,
    deleteWorld,
    setActiveWorldId,
    getActiveWorldId,
    recordBlockHarvest,
    recordBlockPlacement,
    addItemToInventory,
    consumeItemFromInventory,
    exportBundleJSON,
    importBundleJSON,
    estimateLocalStorageUsage,
    safeLocalStorageSet
  };
})(typeof window !== 'undefined' ? window : globalThis);
