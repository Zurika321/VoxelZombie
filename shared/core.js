// ============================================================================
// SHARED CORE ENGINE: Voxel Zombie Survival 3D
// Chứa: PRNG theo seed, Mặc định trong code, Delta Storage, Công thức Map theo
// cấp, Chồng lấn khu vực theo originZ, Rig chuẩn, XP và Đêm Zombie.
// ============================================================================
(function(global) {
  'use strict';

  const DATA_VERSION = '1.2.0';
  const MAP_ALGO_VERSION = 'v1.0-deterministic';
  const STORAGE_KEYS = {
    ADMIN_DELTA: 'vz3d_admin_delta_v1',
    WORLDS_INDEX: 'vz3d_worlds_index_v1',
    WORLD_PREFIX: 'vz3d_world_save_v1_',
    ACTIVE_WORLD_ID: 'vz3d_active_world_id_v1'
  };

  // Ký hiệu đặc biệt trong mẫu khu vực (voxels):
  // - undefined / không có key: "không đặt gì tại vị trí này" (giữ nguyên tầng dưới)
  // - "__VOID__": "cố ý xóa khối ở vị trí này" (tạo cửa, lối đi hoặc khoảng trống)
  const VOID_CELL = '__VOID__';

  // Kích thước chunk / ô khu vực thống nhất (số nguyên)
  const CHUNK_SIZE = 8; // 8x8 block mỗi ô khu vực (chunk)
  const MAX_HEIGHT = 16;
  const DEFAULT_W0 = 3;
  const DEFAULT_H0 = 3;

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

  // Tạo hàm PRNG độc lập cho một chuỗi khóa xác định (seed + tọa độ + salt)
  function createSeededRNG(seedStr, salt = '') {
    const seedFn = xmur3(String(seedStr) + '::' + MAP_ALGO_VERSION + '::' + String(salt));
    return mulberry32(seedFn());
  }

  // Hàm băm 2D/3D trả về số thực [0, 1) hoàn toàn độc lập với thứ tự gọi
  function coordHashFloat(seedStr, x, y, z = 0, tag = 'terrain') {
    const key = `${seedStr}|${MAP_ALGO_VERSION}|${tag}|${x}|${y}|${z}`;
    const h = xmur3(key)();
    return (h >>> 0) / 4294967296;
  }

  // Value noise 2D mượt cho địa hình theo seed (hỗ trợ tọa độ âm & ranh giới chunk)
  function smoothNoise2D(seedStr, wx, wz, scale = 12) {
    const sx = wx / scale;
    const sz = wz / scale;
    const x0 = Math.floor(sx);
    const z0 = Math.floor(sz);
    const fx = sx - x0;
    const fz = sz - z0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fz * fz * (3 - 2 * fz);

    const n00 = coordHashFloat(seedStr, x0, z0, 0, 'n2d');
    const n10 = coordHashFloat(seedStr, x0 + 1, z0, 0, 'n2d');
    const n01 = coordHashFloat(seedStr, x0, z0 + 1, 0, 'n2d');
    const n11 = coordHashFloat(seedStr, x0 + 1, z0 + 1, 0, 'n2d');

    const nx0 = n00 * (1 - u) + n10 * u;
    const nx1 = n01 * (1 - u) + n11 * u;
    return nx0 * (1 - v) + nx1 * v;
  }

  // ==========================================================================
  // 2. TOÀN BỘ NỘI DUNG MẶC ĐỊNH TRONG CODE (DEFAULT DEFINITIONS)
  // ==========================================================================
  const DEFAULT_BLOCKS = {
    blk_bedrock: {
      id: 'blk_bedrock',
      name: 'Đá Nền Đáy',
      solid: true,
      breakable: false,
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
      name: 'Khối Cỏ',
      solid: true,
      breakable: true,
      hardness: 1,
      xpReward: 2,
      dropItem: 'itm_dirt',
      faces: {
        top: 'tex_grass_top', bottom: 'tex_dirt',
        left: 'tex_grass_side', right: 'tex_grass_side',
        front: 'tex_grass_side', back: 'tex_grass_side'
      }
    },
    blk_dirt: {
      id: 'blk_dirt',
      name: 'Khối Đất',
      solid: true,
      breakable: true,
      hardness: 1,
      xpReward: 1,
      dropItem: 'itm_dirt',
      faces: {
        top: 'tex_dirt', bottom: 'tex_dirt',
        left: 'tex_dirt', right: 'tex_dirt',
        front: 'tex_dirt', back: 'tex_dirt'
      }
    },
    blk_stone: {
      id: 'blk_stone',
      name: 'Đá Tự Nhiên',
      solid: true,
      breakable: true,
      hardness: 2,
      xpReward: 5,
      dropItem: 'itm_stone',
      faces: {
        top: 'tex_stone', bottom: 'tex_stone',
        left: 'tex_stone', right: 'tex_stone',
        front: 'tex_stone', back: 'tex_stone'
      }
    },
    blk_wood: {
      id: 'blk_wood',
      name: 'Gỗ Thân Cây',
      solid: true,
      breakable: true,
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
      solid: true,
      breakable: true,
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
      name: 'Quặng Than Lộ Thiên',
      solid: true,
      breakable: true,
      hardness: 3,
      xpReward: 12,
      dropItem: 'itm_coal',
      faces: {
        top: 'tex_coal_ore', bottom: 'tex_coal_ore',
        left: 'tex_coal_ore', right: 'tex_coal_ore',
        front: 'tex_coal_ore', back: 'tex_coal_ore'
      }
    },
    blk_iron_ore: {
      id: 'blk_iron_ore',
      name: 'Quặng Sắt Đồi Cao',
      solid: true,
      breakable: true,
      hardness: 4,
      xpReward: 18,
      dropItem: 'itm_iron',
      faces: {
        top: 'tex_iron_ore', bottom: 'tex_iron_ore',
        left: 'tex_iron_ore', right: 'tex_iron_ore',
        front: 'tex_iron_ore', back: 'tex_iron_ore'
      }
    },
    blk_gold_ore: {
      id: 'blk_gold_ore',
      name: 'Quặng Vàng Hiếm',
      solid: true,
      breakable: true,
      hardness: 5,
      xpReward: 30,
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
      solid: true,
      breakable: true,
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
      solid: true,
      breakable: true,
      hardness: 4,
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
      solid: true,
      breakable: true,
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
      solid: true,
      breakable: true,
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

  // ÍT NHẤT 3 KHU VỰC MẶC ĐỊNH:
  // 1. reg_shelter (Vùng trú ẩn): nơi xuất hiện ban đầu (0,0), luôn đảm bảo đủ cây + đá cơ bản + đèn/bàn chế tạo.
  // 2. reg_wild_forest (Rừng hoang): nhiều cây, có sinh vật trung tính, ít quặng, tầm nhìn đêm hạn chế.
  // 3. reg_ore_hills (Đồi quặng): đá và các loại quặng trên mặt đất, ít cây, rủi ro cao vào ban đêm.
  const DEFAULT_REGIONS = {
    reg_shelter: {
      id: 'reg_shelter',
      name: 'Vùng Trú Ẩn Khởi Đầu',
      biomeType: 'shelter',
      originZ: 10,
      baseElevation: 2,
      treeDensity: 0.14,
      rockDensity: 0.12,
      oreDensity: 0.04,
      nightFogMultiplier: 1.0,
      nightHazardMultiplier: 0.75,
      neutralSpawnChance: 0.35,
      guaranteedStarterResources: true,
      description: 'Nơi xuất hiện ban đầu, luôn có sẵn cây gỗ, tảng đá cơ bản và bàn chế tạo để làm công cụ đầu tiên.',
      // Mẫu công trình nhỏ ở trung tâm vùng trú ẩn (có dùng VOID_CELL làm lối đi)
      voxels: {
        '2,1,2': 'blk_plank', '3,1,2': 'blk_plank', '4,1,2': 'blk_plank',
        '2,1,4': 'blk_plank', '3,1,4': VOID_CELL,   '4,1,4': 'blk_plank',
        '2,2,2': 'blk_plank', '3,2,2': 'blk_lamp',  '4,2,2': 'blk_plank',
        '2,2,4': 'blk_plank', '3,2,4': VOID_CELL,   '4,2,4': 'blk_plank',
        '5,1,3': 'blk_crate'
      }
    },
    reg_wild_forest: {
      id: 'reg_wild_forest',
      name: 'Rừng Hoang Rậm Rạp',
      biomeType: 'forest',
      originZ: 20,
      baseElevation: 2,
      treeDensity: 0.28,
      rockDensity: 0.05,
      oreDensity: 0.02,
      nightFogMultiplier: 1.45, // Tầm nhìn ban đêm hạn chế
      nightHazardMultiplier: 1.1,
      neutralSpawnChance: 0.65, // Nhiều sinh vật trung tính
      guaranteedStarterResources: false,
      description: 'Nhiều cây cổ thụ và sinh vật trung tính, ít quặng; sương mù dày làm giảm tầm nhìn vào ban đêm.',
      voxels: {
        '1,1,1': 'blk_wood', '1,2,1': 'blk_wood', '1,3,1': 'blk_leaves'
      }
    },
    reg_ore_hills: {
      id: 'reg_ore_hills',
      name: 'Đồi Quặng Lộ Thiên',
      biomeType: 'ore_hills',
      originZ: 30,
      baseElevation: 3,
      treeDensity: 0.03,
      rockDensity: 0.22,
      oreDensity: 0.16, // Nhiều đá và quặng lộ thiên trên mặt đất
      nightFogMultiplier: 1.15,
      nightHazardMultiplier: 1.5, // Rủi ro cao hơn vào ban đêm
      neutralSpawnChance: 0.15,
      guaranteedStarterResources: false,
      description: 'Địa hình đồi đá cao với nhiều mạch quặng than, sắt, vàng lộ thiên trên mặt đất; ít cây và zombie hung hãn về đêm.',
      voxels: {
        '6,1,6': 'blk_stone', '6,2,6': 'blk_coal_ore', '5,1,6': 'blk_iron_ore'
      }
    }
  };

  // Mẫu cấu trúc khu vực đặt theo seed hoặc cố định (Region Templates / Stamp Structures)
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

  // PLAYER, QUÁI VÀ RIG MẶC ĐỊNH
  // Mỗi rig bắt buộc có: Head, Humanoid (thành phần dữ liệu, không phải khối cơ thể), và HumanoidRootPart (gốc vị trí & va chạm).
  // Có thể thêm Torso, tay, chân và bộ phận tùy chọn. Thanh máu gắn phía trên Head và đi theo Head.
  const DEFAULT_RIGS = {
    ent_player: {
      id: 'ent_player',
      name: 'Người Sống Sót (Player)',
      role: 'player',
      Humanoid: {
        maxHealth: 100,
        health: 100,
        walkSpeed: 4.8,
        jumpPower: 7.2,
        attackDamage: 18,
        attackRange: 3.2,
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
        // Sinh vật trung tính không tự tấn công; hành vi khi bị đánh được cấu hình riêng ('flee' hoặc 'retaliate')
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

  // VẬT PHẨM VÀ CÔNG CỤ MẶC ĐỊNH
  const DEFAULT_ITEMS = {
    itm_wood_pickaxe: {
      id: 'itm_wood_pickaxe',
      name: 'Cuốc Chim Khởi Đầu',
      type: 'tool',
      miningPower: 2,
      damageBonus: 6,
      icon: '⛏️',
      description: 'Công cụ khai thác đá, quặng và tự vệ ban đầu.'
    },
    itm_stone_axe: {
      id: 'itm_stone_axe',
      name: 'Rìu Đá Sinh Tồn',
      type: 'weapon',
      miningPower: 3,
      damageBonus: 16,
      icon: '🪓',
      description: 'Chặt cây nhanh và tăng sát thương cận chiến chống Zombie.'
    },
    itm_iron_blade: {
      id: 'itm_iron_blade',
      name: 'Kiếm Sắt Chống Zombie',
      type: 'weapon',
      miningPower: 4,
      damageBonus: 28,
      icon: '⚔️',
      description: 'Vũ khí sát thương cao rèn từ quặng sắt.'
    },
    itm_wood: {
      id: 'itm_wood',
      name: 'Khối Gỗ',
      type: 'block',
      placeBlockId: 'blk_wood',
      icon: '🪵',
      description: 'Tài nguyên gỗ tự nhiên, dùng để đặt khối hoặc chế tạo ván gỗ.'
    },
    itm_stone: {
      id: 'itm_stone',
      name: 'Khối Đá',
      type: 'block',
      placeBlockId: 'blk_stone',
      icon: '🪨',
      description: 'Đá khai thác từ thế giới, dùng để xây tường hoặc rèn rìu đá.'
    },
    itm_dirt: {
      id: 'itm_dirt',
      name: 'Khối Đất',
      type: 'block',
      placeBlockId: 'blk_dirt',
      icon: '🟫',
      description: 'Khối đất cơ bản dùng để lấp địa hình.'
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
      description: 'Thắp sáng khu vực trú ẩn vào ban đêm.'
    },
    itm_crate: {
      id: 'itm_crate',
      name: 'Bàn Chế Tạo',
      type: 'block',
      placeBlockId: 'blk_crate',
      icon: '📦',
      description: 'Nhấn phím E khi đứng gần để chế tạo công cụ và vật phẩm.'
    },
    itm_coal: {
      id: 'itm_coal',
      name: 'Than Đá',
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
      description: 'Kim loại quý hiếm ở vùng Đồi Quặng.'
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

  // QUY TẮC XUẤT HIỆN, NGÀY ĐÊM & XP MẶC ĐỊNH TRONG CODE
  const DEFAULT_SPAWN_RULES = {
    dayDurationSec: 75,         // Thời lượng 1 ngày
    nightDurationSec: 55,       // Thời lượng 1 đêm
    safeSpawnRadius: 7.5,       // Khoảng cách an toàn tối thiểu quanh người chơi khi sinh zombie
    maxSpawnRadius: 18.0,
    baseMaxZombies: 4,          // Số zombie tối đa đêm 1
    zombiesPerNightAdd: 2,      // Tăng thêm mỗi đêm
    hardCapMaxZombies: 18,      // Giới hạn trên (upper cap) tránh giật lag
    baseSpawnIntervalSec: 5.0,  // Tốc độ sinh cơ bản
    minSpawnIntervalSec: 1.6,   // Giới hạn dưới khoảng cách thời gian sinh
    hpScalePerNight: 0.18,      // Máu zombie tăng 18% mỗi đêm sống sót
    maxHpMultiplier: 3.5,       // Giới hạn trên hệ số máu
    dmgScalePerNight: 0.14,     // Sát thương tăng 14% mỗi đêm
    maxDmgMultiplier: 3.0,      // Giới hạn trên hệ số sát thương
    speedScalePerNight: 0.05,   // Tốc độ chạy tăng 5% mỗi đêm
    maxSpeedMultiplier: 1.55,
    // Ban ngày: ngừng sinh zombie mới. Quy tắc nhất quán cho zombie đang tồn tại khi trời sáng:
    // 'burn_despawn': zombie bốc cháy dưới nắng và biến mất sau vài giây (mặc định nhất quán)
    // 'persist': zombie tiếp tục hoạt động ban ngày
    daylightZombiePolicy: 'burn_despawn',
    xpBaseThreshold: 40,        // Ngưỡng XP lên cấp 2
    xpThresholdGrowth: 30,      // Tăng thêm mỗi cấp
    w0: DEFAULT_W0,
    h0: DEFAULT_H0
  };

  const DEFAULT_STARTER_INVENTORY = [
    { itemId: 'itm_wood_pickaxe', count: 1 },
    { itemId: 'itm_plank', count: 12 },
    { itemId: 'itm_lamp', count: 2 },
    { itemId: 'itm_apple', count: 3 }
  ];

  const DEFAULT_RECIPES = [
    {
      id: 'rcp_planks',
      name: '4 Ván Gỗ Xây Dựng',
      outputItemId: 'itm_plank',
      outputCount: 4,
      cost: [{ itemId: 'itm_wood', count: 1 }]
    },
    {
      id: 'rcp_stone_axe',
      name: 'Rìu Đá Sinh Tồn',
      outputItemId: 'itm_stone_axe',
      outputCount: 1,
      cost: [{ itemId: 'itm_wood', count: 2 }, { itemId: 'itm_stone', count: 2 }]
    },
    {
      id: 'rcp_brick',
      name: '4 Tường Đá Phòng Thủ',
      outputItemId: 'itm_brick',
      outputCount: 4,
      cost: [{ itemId: 'itm_stone', count: 2 }]
    },
    {
      id: 'rcp_lamp',
      name: '2 Đèn Lồng Trú Ẩn',
      outputItemId: 'itm_lamp',
      outputCount: 2,
      cost: [{ itemId: 'itm_wood', count: 1 }, { itemId: 'itm_coal', count: 1 }]
    },
    {
      id: 'rcp_iron_blade',
      name: 'Kiếm Sắt Chống Zombie',
      outputItemId: 'itm_iron_blade',
      outputCount: 1,
      cost: [{ itemId: 'itm_wood', count: 1 }, { itemId: 'itm_iron', count: 2 }]
    }
  ];

  // ==========================================================================
  // 3. QUẢN LÝ LOCALSTORAGE AN TOÀN & DELTA STORAGE (KHÔNG SAO CHÉP MẶC ĐỊNH)
  // ==========================================================================
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // Tính phần khác biệt (delta) giữa object đã sửa và object mặc định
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
      blocks: {},            // id -> delta fields hoặc full custom block, hoặc { _disabled: true }
      textures: {},          // id -> { name, color, accent, pattern, url }
      regions: {},           // id -> delta fields hoặc custom region
      regionPlacements: [],  // Danh sách khu vực đặt cố định hoặc quy tắc đặt thêm của admin
      rigs: {},              // id -> delta fields hoặc custom rig
      items: {},             // id -> delta fields hoặc custom item
      spawnRules: {}         // chỉ lưu những khóa khác với DEFAULT_SPAWN_RULES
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

  // Hợp nhất dữ liệu mặc định trong code với phần delta của Admin khi chạy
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
      regions,
      regionPlacements: placements,
      rigs,
      items,
      spawnRules,
      recipes: deepClone(DEFAULT_RECIPES)
    };
  }

  // Lưu thay đổi 1 thực thể từ Admin mà chỉ ghi phần khác biệt so với mặc định
  function saveAdminEntityOverride(category, id, newEntityObj) {
    const defaultsMap = {
      blocks: DEFAULT_BLOCKS,
      textures: (global.VZTextures && global.VZTextures.DEFAULT_TEXTURES) || {},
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
  // Với cấp L >= 1:
  // width(L)  = W0 + 2 * (L - 1)
  // height(L) = H0 + 2 * floor((L - 1) / 2)
  // Không tạo nửa khu vực!
  function getMapDimensionsForLevel(level, w0 = DEFAULT_W0, h0 = DEFAULT_H0) {
    const L = Math.max(1, Math.floor(Number(level) || 1));
    const width = w0 + 2 * (L - 1);
    const accumulatedHalfRowsEachSide = (L - 1) * 0.5;
    const fullRowsEachSide = Math.floor((L - 1) / 2);
    const height = h0 + 2 * fullRowsEachSide;

    // Tâm map tại ô khu vực (0, 0) khi W0, H0 lẻ (mặc định 3x3 -> [-1..1] x [-1..1])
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
        `Lên cấp ${next.level}! Mở rộng map từ ${prev.width}×${prev.height} lên ${next.width}×${next.height} ô khu vực ` +
        `(+${addedColsLeft} cột trái, +${addedColsRight} cột phải` +
        (addedRowsTop > 0 || addedRowsBottom > 0
          ? `, +${addedRowsTop} hàng trên, +${addedRowsBottom} hàng dưới).`
          : `, tích lũy ${(next.accumulatedHalfRowsEachSide % 1).toFixed(1)} hàng trên/dưới).`)
    };
  }

  // ==========================================================================
  // 6. PHÂN BỐ KHU VỰC THEO SEED & ƯU TIÊN CHỒNG LẤN (ORIGIN_Z & TIERS)
  // ==========================================================================
  // Thứ tự tầng ưu tiên (cao xuống thấp):
  // Tầng 4 (cao nhất): Thay đổi đã lưu của người chơi (playerMods: đặt khối hoặc xóa khối)
  // Tầng 3: Khu vực do Admin đặt cố định (tier: 'admin_fixed')
  // Tầng 2: Mẫu khu vực được seed chọn (tier: 'seed_template')
  // Tầng 1: Địa hình mặc định theo khu vực sinh thái (tier: 'base_terrain')
  // Trong cùng một tầng ưu tiên: so sánh originZ cao hơn thắng; nếu originZ bằng nhau,
  // so sánh regionId theo thứ tự từ điển cố định (localeCompare / >) để không phụ thuộc thứ tự tải.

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

  // Chọn khu vực sinh thái mặc định cho chunk (cx, cz) từ seed
  function selectBiomeRegionForChunk(seedStr, cx, cz, registry) {
    const regions = registry.regions || DEFAULT_REGIONS;
    // Đảm bảo ô khởi đầu (0, 0) luôn là Vùng Trú Ẩn
    if (cx === 0 && cz === 0 && regions.reg_shelter) {
      return regions.reg_shelter;
    }
    // Đảm bảo trong 3x3 khởi đầu có đủ cả Rừng Hoang và Đồi Quặng để người chơi không bao giờ bị kẹt seed
    if (cx === 1 && cz === 0 && regions.reg_wild_forest) return regions.reg_wild_forest;
    if (cx === -1 && cz === 0 && regions.reg_ore_hills) return regions.reg_ore_hills;

    const avail = Object.values(regions).filter(r => !r._disabled);
    if (avail.length === 0) return DEFAULT_REGIONS.reg_shelter;

    const h = coordHashFloat(seedStr, cx, cz, 0, 'biome_pick');
    // Phân phối có trọng số
    const nonShelter = avail.filter(r => r.id !== 'reg_shelter');
    const pool = nonShelter.length > 0 ? nonShelter : avail;
    // Sắp xếp pool theo id cố định trước khi chọn bằng hash
    pool.sort((a, b) => (a.id > b.id ? 1 : -1));
    const idx = Math.floor(h * pool.length) % pool.length;
    return pool[idx];
  }

  // Lấy danh sách tất cả các lớp khu vực (candidate layers) tác động lên chunk (cx, cz)
  function getOverlappingRegionsForChunk(seedStr, cx, cz, registry) {
    const regions = registry.regions || DEFAULT_REGIONS;
    const placements = registry.regionPlacements || DEFAULT_REGION_PLACEMENTS;
    const candidates = [];

    // 1. Khu vực nền theo seed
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

    // 2. Mẫu khu vực được seed chọn ngẫu nhiên xác định (seed_template)
    const templateRoll = coordHashFloat(seedStr, cx, cz, 1, 'seed_stamp');
    if ((cx === 0 && cz === 0) || templateRoll < 0.45) {
      const stampRegion = (cx === 0 && cz === 0 && regions.reg_shelter) ? regions.reg_shelter : baseRegion;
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

    // 3. Các khu vực do Admin đặt cố định hoặc chồng lên tọa độ chunk (cx, cz)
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

    // Sắp xếp từ ưu tiên thấp đến ưu tiên cao theo compareRegionPriority
    // Vì tiêu chí so sánh (tier, originZ, regionId) là toàn phần, kết quả hoàn toàn bất biến với thứ tự nạp!
    candidates.sort(compareRegionPriority);
    return candidates;
  }

  // Giải quyết chồng lấn giữa các mẫu khu vực (dùng cho cả Engine tạo chunk và Trình xem trước chồng khu vực ở trang Admin)
  // Mỗi mẫu có: { regionId, tier, originZ, offsetX, offsetY, offsetZ, voxels: { "lx,ly,lz": blockId | "__VOID__" } }
  function resolveRegionOverlapPreview(layers) {
    // Sắp xếp bản sao theo đúng quy tắc ưu tiên bất biến
    const sorted = [...layers].sort(compareRegionPriority);
    const resolvedCells = {}; // "x,y,z" -> { blockId, winningRegionId, winningOriginZ, winningTier, history: [] }

    for (const layer of sorted) {
      const ox = Number(layer.offsetX) || 0;
      const oy = Number(layer.offsetY) || 0;
      const oz = Number(layer.offsetZ) || 0;
      const voxels = layer.voxels || (layer.region && layer.region.voxels) || {};

      for (const [localCoord, val] of Object.entries(voxels)) {
        // Nếu val === undefined hoặc null: "không đặt gì tại vị trí này" -> bỏ qua, không ghi đè tầng dưới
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
          action: val === VOID_CELL ? 'VOID (Cố ý xóa khối)' : `Đặt ${val}`
        });

        // Nếu val === VOID_CELL: "cố ý xóa khối ở vị trí này" -> đặt blockId = null để đục lỗ/cửa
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
  // 7. SINH ĐỊA HÌNH CHUNK TỪ SEED + ÁP DỤNG THAY ĐỔI ĐÃ LƯU
  // ==========================================================================
  // Tạo dữ liệu khối cho 1 chunk (cx, cz) hoàn toàn độc lập thứ tự tải.
  // Trả về:
  // - blocks: Map "wx,wy,wz" -> { blockId, naturalResource: boolean, sourceRegionId, originZ }
  // - dominantRegion: thông tin khu vực ưu tiên cao nhất tại chunk
  function generateChunkData(seedStr, cx, cz, registry, worldSave = null) {
    const layers = getOverlappingRegionsForChunk(seedStr, cx, cz, registry);
    const dominantLayer = layers[layers.length - 1] || {
      regionId: 'reg_shelter',
      region: DEFAULT_REGIONS.reg_shelter,
      originZ: 10,
      tier: 'base_terrain'
    };
    const biome = dominantLayer.region || DEFAULT_REGIONS.reg_shelter;

    const blocks = new Map();
    const surfaceHeights = {}; // "lx,lz" -> wy
    const wxStart = cx * CHUNK_SIZE;
    const wzStart = cz * CHUNK_SIZE;

    const playerMods = (worldSave && worldSave.playerMods) || {};
    const harvestedMap = (worldSave && worldSave.harvestedResources) || {};

    // Bước 1: Tạo địa hình nền (Tầng 1 - base_terrain)
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        const wx = wxStart + lx;
        const wz = wzStart + lz;

        const n = smoothNoise2D(seedStr, wx, wz, 10);
        const baseElev = Number(biome.baseElevation) || 2;
        const hillAmp = biome.biomeType === 'ore_hills' ? 3 : 2;
        // Khu vực trung tâm vùng trú ẩn (0,0) làm phẳng để dễ xây dựng và đặt mẫu khu vực
        let surfY = Math.max(1, Math.min(MAX_HEIGHT - 6, Math.floor(baseElev + n * hillAmp)));
        if (cx === 0 && cz === 0 && lx >= 1 && lx <= 6 && lz >= 1 && lz <= 6) {
          surfY = 2;
        }
        surfaceHeights[`${lx},${lz}`] = surfY;

        // Đá nền đáy y = 0
        blocks.set(`${wx},0,${wz}`, {
          blockId: 'blk_bedrock',
          naturalResource: false,
          sourceRegionId: biome.id,
          originZ: dominantLayer.originZ
        });

        for (let y = 1; y <= surfY; y++) {
          let bId = 'blk_dirt';
          if (y === surfY) {
            bId = biome.biomeType === 'ore_hills' && surfY >= 4 ? 'blk_stone' : 'blk_grass';
          } else if (y < surfY - 1) {
            bId = 'blk_stone';
          }
          blocks.set(`${wx},${y},${wz}`, {
            blockId: bId,
            naturalResource: false,
            sourceRegionId: biome.id,
            originZ: dominantLayer.originZ
          });
        }
      }
    }

    // Bước 2: Đặt tài nguyên tự nhiên trên mặt đất (Cây, Đá, Quặng lộ thiên)
    // Đảm bảo Vùng Trú Ẩn khởi đầu (0,0) luôn có tài nguyên thiết yếu (gỗ, đá, than) bất kể seed!
    if (cx === 0 && cz === 0 && biome.guaranteedStarterResources) {
      const starterNodes = [
        { lx: 1, lz: 6, type: 'tree' },
        { lx: 6, lz: 1, type: 'tree' },
        { lx: 6, lz: 6, type: 'rock_coal' },
        { lx: 1, lz: 5, type: 'rock_iron' }
      ];
      for (const node of starterNodes) {
        const wx = wxStart + node.lx;
        const wz = wzStart + node.lz;
        const sy = surfaceHeights[`${node.lx},${node.lz}`] + 1;
        if (node.type === 'tree') {
          placeNaturalTree(blocks, wx, sy, wz, biome.id, dominantLayer.originZ);
        } else if (node.type === 'rock_coal') {
          blocks.set(`${wx},${sy},${wz}`, { blockId: 'blk_stone', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
          blocks.set(`${wx},${sy + 1},${wz}`, { blockId: 'blk_coal_ore', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
        } else if (node.type === 'rock_iron') {
          blocks.set(`${wx},${sy},${wz}`, { blockId: 'blk_stone', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
          blocks.set(`${wx},${sy + 1},${wz}`, { blockId: 'blk_iron_ore', naturalResource: true, sourceRegionId: biome.id, originZ: dominantLayer.originZ });
        }
      }
    }

    // Phân bố cây, đá, quặng trên mặt đất theo seed cho toàn chunk
    for (let lx = 1; lx < CHUNK_SIZE - 1; lx++) {
      for (let lz = 1; lz < CHUNK_SIZE - 1; lz++) {
        // Tránh đè lên khu nhà trú ẩn ở giữa chunk (0,0)
        if (cx === 0 && cz === 0 && lx >= 2 && lx <= 5 && lz >= 2 && lz <= 5) continue;
        if (cx === 0 && cz === 0 && ((lx === 1 && lz === 6) || (lx === 6 && lz === 1) || (lx === 6 && lz === 6) || (lx === 1 && lz === 5))) continue;

        const wx = wxStart + lx;
        const wz = wzStart + lz;
        const sy = surfaceHeights[`${lx},${lz}`] + 1;
        const rRoll = coordHashFloat(seedStr, wx, wz, 2, 'res_roll');
        const subRoll = coordHashFloat(seedStr, wx, wz, 3, 'res_sub');

        const treeCut = Number(biome.treeDensity) || 0.1;
        const rockCut = treeCut + (Number(biome.rockDensity) || 0.08);
        const oreCut = rockCut + (Number(biome.oreDensity) || 0.05);

        if (rRoll < treeCut) {
          placeNaturalTree(blocks, wx, sy, wz, biome.id, dominantLayer.originZ);
        } else if (rRoll < rockCut) {
          blocks.set(`${wx},${sy},${wz}`, {
            blockId: 'blk_stone',
            naturalResource: true,
            sourceRegionId: biome.id,
            originZ: dominantLayer.originZ
          });
          if (subRoll > 0.55) {
            blocks.set(`${wx},${sy + 1},${wz}`, {
              blockId: 'blk_stone',
              naturalResource: true,
              sourceRegionId: biome.id,
              originZ: dominantLayer.originZ
            });
          }
        } else if (rRoll < oreCut) {
          let oreId = 'blk_coal_ore';
          if (subRoll > 0.82) oreId = 'blk_gold_ore';
          else if (subRoll > 0.42) oreId = 'blk_iron_ore';
          blocks.set(`${wx},${sy},${wz}`, {
            blockId: oreId,
            naturalResource: true,
            sourceRegionId: biome.id,
            originZ: dominantLayer.originZ
          });
        }
      }
    }

    // Bước 3: Áp dụng các mẫu khu vực chồng lấn (Tầng 2 seed_template & Tầng 3 admin_fixed) theo đúng thứ tự originZ và regionId
    const templateLayers = layers.filter(l => l.tier !== 'base_terrain').map(l => ({
      regionId: l.regionId,
      tier: l.tier,
      originZ: l.originZ,
      offsetX: l.offsetX || 0,
      offsetY: surfaceHeights['3,3'] || 2,
      offsetZ: l.offsetZ || 0,
      voxels: (l.region && l.region.voxels) || {}
    }));

    const resolvedStamp = resolveRegionOverlapPreview(templateLayers);
    for (const cell of Object.values(resolvedStamp.cells)) {
      if (cell.x < 0 || cell.x >= CHUNK_SIZE || cell.z < 0 || cell.z >= CHUNK_SIZE) continue;
      const wx = wxStart + cell.x;
      const wy = cell.y;
      const wz = wzStart + cell.z;
      if (wy <= 0 || wy >= MAX_HEIGHT) continue;
      const wKey = `${wx},${wy},${wz}`;

      if (cell.isVoidCarved || cell.blockId === null) {
        // Cố ý xóa khối ở vị trí này (tạo cửa / lối đi)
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

    // Bước 4 (Ưu tiên cao nhất - Tầng 4): Thay đổi đã lưu của người chơi (playerMods & harvestedResources)
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        const wx = wxStart + lx;
        const wz = wzStart + lz;
        for (let wy = 1; wy < MAX_HEIGHT; wy++) {
          const wKey = `${wx},${wy},${wz}`;
          // Nếu tài nguyên tự nhiên đã bị khai thác trong quá khứ -> xóa khối tự nhiên
          if (harvestedMap[wKey] && (!playerMods[wKey])) {
            blocks.delete(wKey);
          }
          if (Object.prototype.hasOwnProperty.call(playerMods, wKey)) {
            const modVal = playerMods[wKey];
            if (modVal === null || modVal === VOID_CELL) {
              blocks.delete(wKey);
            } else {
              // Khối do người chơi tự đặt: naturalResource = false để khi phá lại KHÔNG nhận XP!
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
      layers,
      blocks
    };
  }

  function placeNaturalTree(blocksMap, wx, baseWy, wz, regionId, originZ) {
    // Thân gỗ cao 3 khối
    for (let h = 0; h < 3; h++) {
      blocksMap.set(`${wx},${baseWy + h},${wz}`, {
        blockId: 'blk_wood',
        naturalResource: true,
        sourceRegionId: regionId,
        originZ
      });
    }
    // Tán lá
    const leafCoords = [
      [0, 3, 0],
      [-1, 2, 0], [1, 2, 0], [0, 2, -1], [0, 2, 1],
      [-1, 3, 0], [1, 3, 0], [0, 3, -1], [0, 3, 1]
    ];
    for (const [dx, dy, dz] of leafCoords) {
      const k = `${wx + dx},${baseWy + dy},${wz + dz}`;
      if (!blocksMap.has(k)) {
        blocksMap.set(k, {
          blockId: 'blk_leaves',
          naturalResource: true,
          sourceRegionId: regionId,
          originZ
        });
      }
    }
  }

  // ==========================================================================
  // 8. CÔNG THỨC XP, CẤP ĐỘ VÀ ĐÊM ZOMBIE CÓ GIỚI HẠN TRÊN
  // ==========================================================================
  function getXpThresholdForLevel(level, rules = DEFAULT_SPAWN_RULES) {
    const L = Math.max(1, Math.floor(Number(level) || 1));
    return (Number(rules.xpBaseThreshold) || 40) + (L - 1) * (Number(rules.xpThresholdGrowth) || 30);
  }

  // Cộng XP cho người chơi và tự động mở rộng cấp + thông báo map mới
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

  // Tính thông số đợt Zombie theo số đêm đã sống sót (có giới hạn trên rõ ràng)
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
  // 9. QUẢN LÝ BẢN LƯU THẾ GIỚI (DELTA WORLD SAVE & JSON IMPORT/EXPORT)
  // ==========================================================================
  // Không lưu toàn bộ địa hình hoặc toàn bộ khu vực đã mở khóa!
  // Chỉ lưu: seed, mapAlgoVersion, cấp/XP, trạng thái người chơi, số đêm,
  // playerMods (khối người chơi thêm/xóa), harvestedResources (tài nguyên tự nhiên đã khai thác để không nhận XP lặp).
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
      timeOfDaySec: 12,      // Bắt đầu vào buổi sáng
      isNight: false,
      nightsSurvived: 0,
      currentDayCount: 1,
      player: {
        level: 1,
        xp: 0,
        health: 100,
        maxHealth: 100,
        pos: [3.5, 5.0, 1.5], // Trong vùng trú ẩn (0,0)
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
      // Chỉ lưu tọa độ khối thay đổi: "wx,wy,wz" -> blockId (hoặc null nếu xóa)
      playerMods: {},
      // Lưu đánh dấu tài nguyên tự nhiên đã nhận XP khai thác: "wx,wy,wz" -> 1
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

    // Cập nhật danh mục tóm tắt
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
      const parsed = JSON.parse(raw);
      return parsed;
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

  // Khai thác khối tại (wx, wy, wz): kiểm tra xem có phải tài nguyên tự nhiên chưa khai thác không
  function recordBlockHarvest(worldSave, chunkBlocksMap, wx, wy, wz, registry) {
    const key = `${wx},${wy},${wz}`;
    const cell = chunkBlocksMap.get(key);
    if (!cell) return { success: false, error: 'Không có khối tại vị trí này.' };

    const blockDef = (registry.blocks && registry.blocks[cell.blockId]) || DEFAULT_BLOCKS[cell.blockId];
    if (!blockDef || blockDef.breakable === false) {
      return { success: false, error: 'Khối này không thể phá hủy.' };
    }

    const wasAlreadyHarvested = Boolean(worldSave.harvestedResources[key]);
    const isPlayerPlaced = Boolean(cell.playerPlaced);
    const isNatural = Boolean(cell.naturalResource) && !isPlayerPlaced && !wasAlreadyHarvested;

    // Ghi nhận xóa khối vào playerMods
    worldSave.playerMods[key] = null;
    chunkBlocksMap.delete(key);
    worldSave.player.stats.blocksMined = (worldSave.player.stats.blocksMined || 0) + 1;

    // Thêm vật phẩm rơi vào túi đồ
    if (blockDef.dropItem) {
      addItemToInventory(worldSave.player.inventory, blockDef.dropItem, 1);
    }

    let xpResult = { leveledUp: false, xpGained: 0, expansions: [] };
    if (isNatural && (Number(blockDef.xpReward) || 0) > 0) {
      worldSave.harvestedResources[key] = 1;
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

  // Đặt khối tại (wx, wy, wz): đánh dấu playerPlaced = true để khi tự phá không nhận XP
  function recordBlockPlacement(worldSave, chunkBlocksMap, wx, wy, wz, blockId) {
    const key = `${wx},${wy},${wz}`;
    if (chunkBlocksMap.has(key)) {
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

  // Xuất / Nhập JSON toàn bộ hoặc từng thế giới kèm kiểm tra version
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
    // Hỗ trợ nhập cả gói bundle hoặc 1 file world đơn lẻ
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
    return { ok: false, error: 'Không nhận diện được cấu trúc JSON (cần VZ3D_SAVE_BUNDLE hoặc World Save hợp lệ).' };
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

  // Xuất API ra global
  global.VZCore = {
    DATA_VERSION,
    MAP_ALGO_VERSION,
    STORAGE_KEYS,
    VOID_CELL,
    CHUNK_SIZE,
    MAX_HEIGHT,
    DEFAULT_W0,
    DEFAULT_H0,
    DEFAULT_BLOCKS,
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
    computeObjectDiff,
    createEmptyAdminDelta,
    loadAdminDelta,
    saveAdminDelta,
    getEffectiveRegistry,
    saveAdminEntityOverride,
    setAdminEntityDisabled,
    validateRigDefinition,
    getMapDimensionsForLevel,
    isChunkUnlocked,
    isWorldPosUnlocked,
    getLevelExpansionDiff,
    compareRegionPriority,
    selectBiomeRegionForChunk,
    getOverlappingRegionsForChunk,
    resolveRegionOverlapPreview,
    generateChunkData,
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
