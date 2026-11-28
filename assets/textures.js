// Procedural Atlas & Texture URI Generator (Small Data URIs / Procedural SVG Paths)
// Texture lớn dùng đường dẫn hoặc mã textureId, không lưu ảnh lớn vào localStorage.
(function(global) {
  function makeSvgDataUri(bg, fg, patternType) {
    let inner = '';
    if (patternType === 'noise') {
      inner = `<rect x="0" y="0" width="16" height="16" fill="${bg}"/>
               <rect x="2" y="2" width="3" height="3" fill="${fg}" opacity="0.35"/>
               <rect x="10" y="4" width="4" height="3" fill="${fg}" opacity="0.3"/>
               <rect x="5" y="11" width="5" height="3" fill="${fg}" opacity="0.35"/>
               <rect x="12" y="12" width="2" height="2" fill="${fg}" opacity="0.4"/>`;
    } else if (patternType === 'grass_side') {
      inner = `<rect x="0" y="0" width="16" height="16" fill="${bg}"/>
               <rect x="0" y="0" width="16" height="4" fill="${fg}"/>
               <rect x="2" y="4" width="2" height="2" fill="${fg}"/>
               <rect x="7" y="4" width="3" height="3" fill="${fg}"/>
               <rect x="13" y="4" width="2" height="2" fill="${fg}"/>`;
    } else if (patternType === 'wood_side') {
      inner = `<rect x="0" y="0" width="16" height="16" fill="${bg}"/>
               <rect x="2" y="0" width="2" height="16" fill="${fg}" opacity="0.4"/>
               <rect x="7" y="0" width="3" height="16" fill="${fg}" opacity="0.35"/>
               <rect x="13" y="0" width="2" height="16" fill="${fg}" opacity="0.4"/>`;
    } else if (patternType === 'wood_top') {
      inner = `<rect x="0" y="0" width="16" height="16" fill="${bg}"/>
               <rect x="2" y="2" width="12" height="12" fill="none" stroke="${fg}" stroke-width="1.5"/>
               <rect x="5" y="5" width="6" height="6" fill="none" stroke="${fg}" stroke-width="1.2"/>`;
    } else if (patternType === 'ore') {
      inner = `<rect x="0" y="0" width="16" height="16" fill="${bg}"/>
               <rect x="3" y="3" width="3" height="3" fill="${fg}"/>
               <rect x="10" y="4" width="3" height="2" fill="${fg}"/>
               <rect x="5" y="10" width="4" height="3" fill="${fg}"/>
               <rect x="11" y="11" width="2" height="3" fill="${fg}"/>`;
    } else if (patternType === 'plank') {
      inner = `<rect x="0" y="0" width="16" height="16" fill="${bg}"/>
               <line x1="0" y1="4" x2="16" y2="4" stroke="${fg}" stroke-width="1"/>
               <line x1="0" y1="8" x2="16" y2="8" stroke="${fg}" stroke-width="1"/>
               <line x1="0" y1="12" x2="16" y2="12" stroke="${fg}" stroke-width="1"/>
               <line x1="8" y1="0" x2="8" y2="4" stroke="${fg}" stroke-width="1"/>
               <line x1="4" y1="4" x2="4" y2="8" stroke="${fg}" stroke-width="1"/>
               <line x1="12" y1="8" x2="12" y2="12" stroke="${fg}" stroke-width="1"/>`;
    } else {
      inner = `<rect x="0" y="0" width="16" height="16" fill="${bg}"/>
               <rect x="1" y="1" width="14" height="14" fill="none" stroke="${fg}" stroke-width="1" opacity="0.4"/>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 16 16" shape-rendering="crispEdges">${inner}</svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  const DEFAULT_TEXTURES = {
    tex_grass_top: { id: 'tex_grass_top', name: 'Cỏ Mặt Trên', color: '#4d9e3f', accent: '#3b7d30', pattern: 'noise', url: makeSvgDataUri('#4d9e3f', '#3b7d30', 'noise') },
    tex_grass_side: { id: 'tex_grass_side', name: 'Cỏ Mặt Bên', color: '#7c5836', accent: '#4d9e3f', pattern: 'grass_side', url: makeSvgDataUri('#7c5836', '#4d9e3f', 'grass_side') },
    tex_dirt: { id: 'tex_dirt', name: 'Đất Nền', color: '#7c5836', accent: '#5e4126', pattern: 'noise', url: makeSvgDataUri('#7c5836', '#5e4126', 'noise') },
    tex_stone: { id: 'tex_stone', name: 'Đá Xám', color: '#7d848c', accent: '#5a6066', pattern: 'noise', url: makeSvgDataUri('#7d848c', '#5a6066', 'noise') },
    tex_wood_side: { id: 'tex_wood_side', name: 'Thân Gỗ Bên', color: '#6e4e2e', accent: '#4a331c', pattern: 'wood_side', url: makeSvgDataUri('#6e4e2e', '#4a331c', 'wood_side') },
    tex_wood_top: { id: 'tex_wood_top', name: 'Thân Gỗ Trên', color: '#a67f53', accent: '#6e4e2e', pattern: 'wood_top', url: makeSvgDataUri('#a67f53', '#6e4e2e', 'wood_top') },
    tex_leaves: { id: 'tex_leaves', name: 'Tán Lá Rừng', color: '#2e6f32', accent: '#1e4d21', pattern: 'noise', url: makeSvgDataUri('#2e6f32', '#1e4d21', 'noise') },
    tex_coal_ore: { id: 'tex_coal_ore', name: 'Quặng Than', color: '#7d848c', accent: '#1b1d1f', pattern: 'ore', url: makeSvgDataUri('#7d848c', '#1b1d1f', 'ore') },
    tex_iron_ore: { id: 'tex_iron_ore', name: 'Quặng Sắt', color: '#7d848c', accent: '#d99b66', pattern: 'ore', url: makeSvgDataUri('#7d848c', '#d99b66', 'ore') },
    tex_gold_ore: { id: 'tex_gold_ore', name: 'Quặng Vàng', color: '#7d848c', accent: '#f5cc27', pattern: 'ore', url: makeSvgDataUri('#7d848c', '#f5cc27', 'ore') },
    tex_plank: { id: 'tex_plank', name: 'Ván Gỗ Chế Tạo', color: '#b88c5a', accent: '#856138', pattern: 'plank', url: makeSvgDataUri('#b88c5a', '#856138', 'plank') },
    tex_brick: { id: 'tex_brick', name: 'Tường Đá Kiên Cố', color: '#636970', accent: '#3e4247', pattern: 'plank', url: makeSvgDataUri('#636970', '#3e4247', 'plank') },
    tex_crate: { id: 'tex_crate', name: 'Hòm Tiếp Tế', color: '#9c6c38', accent: '#4d3216', pattern: 'wood_top', url: makeSvgDataUri('#9c6c38', '#4d3216', 'wood_top') },
    tex_lamp: { id: 'tex_lamp', name: 'Đèn Lồng Sinh Tồn', color: '#f5b82e', accent: '#fff3a1', pattern: 'wood_top', url: makeSvgDataUri('#f5b82e', '#fff3a1', 'wood_top') },
    tex_bedrock: { id: 'tex_bedrock', name: 'Đá Nền Đáy', color: '#2b2d2f', accent: '#121314', pattern: 'noise', url: makeSvgDataUri('#2b2d2f', '#121314', 'noise') }
  };

  global.VZTextures = {
    DEFAULT_TEXTURES,
    makeSvgDataUri
  };
})(typeof window !== 'undefined' ? window : globalThis);
