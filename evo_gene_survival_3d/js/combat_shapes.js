/**
 * Hệ Thống Hình Dạng Vùng Đánh & Thực Thể Chiến Đấu (js/combat_shapes.js)
 * - Hàm hình học trên mặt phẳng XZ: hitCircle, hitCone(origin, yaw, range, angleDeg), hitCapsule(p0, p1, width)
 * - Quản lý Telegraph (cảnh báo dưới đất có windup), Đạn thẳng (linearProjectile),
 *   Đạn cong parabol (arcProjectile), Vùng đất (groundZone), Bẫy (trap), và Dash thật qua nhiều frame.
 */
(function () {
  function normalizeAngleRad(a) {
    while (a <= -Math.PI) a += Math.PI * 2;
    while (a > Math.PI) a -= Math.PI * 2;
    return a;
  }

  /**
   * Kiểm tra mục tiêu `target` {x, z} có nằm trong hình tròn tâm `origin` {x, z}, bán kính `radius` không.
   */
  function hitCircle(origin, radius, target, targetRadius = 0) {
    if (!origin || !target) return false;
    const dx = target.x - origin.x;
    const dz = target.z - origin.z;
    const r = Math.max(0, radius) + Math.max(0, targetRadius);
    return dx * dx + dz * dz <= r * r + 1e-7;
  }

  /**
   * Kiểm tra mục tiêu `target` {x, z} có nằm trong hình quạt (cone) gốc `origin` {x, z},
   * hướng `yaw` (rad, 0 là +Z, PI/2 là +X theo chuẩn Math.atan2(dx, dz)), tầm `range`, góc mở `angleDeg` không.
   */
  function hitCone(origin, yaw, range, angleDeg, target, targetRadius = 0) {
    if (!origin || !target || range <= 0 || angleDeg <= 0) return false;
    const dx = target.x - origin.x;
    const dz = target.z - origin.z;
    const dist = Math.hypot(dx, dz);
    const maxR = range + Math.max(0, targetRadius);
    if (dist > maxR + 1e-7) return false;
    if (dist <= 1e-5) return true; // Trùng tâm gốc quạt luôn tính trúng

    const targetYaw = Math.atan2(dx, dz);
    const diff = Math.abs(normalizeAngleRad(targetYaw - yaw));
    const halfAngleRad = ((angleDeg * 0.5) * Math.PI) / 180;
    // Cho phép biên sai số góc nhỏ theo bán kính mục tiêu
    const angularPad = targetRadius > 0 && dist > targetRadius ? Math.asin(Math.min(0.95, targetRadius / dist)) * 0.35 : 0;
    return diff <= halfAngleRad + angularPad + 1e-6;
  }

  /**
   * Kiểm tra mục tiêu `target` {x, z} có nằm trong hình con nhộng (capsule) nối từ `p0` {x, z} tới `p1` {x, z}
   * với bề rộng `width` (bán kính mỗi bên là `width / 2`) không.
   */
  function hitCapsule(p0, p1, width, target, targetRadius = 0) {
    if (!p0 || !p1 || !target || width <= 0) return false;
    const vx = p1.x - p0.x;
    const vz = p1.z - p0.z;
    const wx = target.x - p0.x;
    const wz = target.z - p0.z;

    const lenSq = vx * vx + vz * vz;
    let t = 0;
    if (lenSq > 1e-8) {
      t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
    }
    const closestX = p0.x + t * vx;
    const closestZ = p0.z + t * vz;
    const dist = Math.hypot(target.x - closestX, target.z - closestZ);
    const halfW = width * 0.5 + Math.max(0, targetRadius);
    return dist <= halfW + 1e-7;
  }

  window.CombatShapes = {
    normalizeAngleRad,
    hitCircle,
    hitCone,
    hitCapsule,
  };
})();
