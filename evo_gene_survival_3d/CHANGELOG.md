# CHANGELOG — Evo Gene Survival 3D

## Bản V3 — Đại Tu Cấy Ghép Sinh Sản, Thức Tỉnh Phi Sinh Vật Nguyên Tố, Boss Đa Kỹ Năng & JSON Chuẩn Studio v23

### 1. Sửa triệt để quy trình Mở Khóa Mẫu Phôi → Cấy Ghép Khi Sinh Sản
- Tách bạch hoàn toàn `unlockedParts` (**Mẫu Phôi** nhận từ nhiệm vụ) với `equippedParts` & `graftedParts` (**Bộ Phận Đã Cấy** trong lúc Sinh Sản tại Tổ Nhà).
- Hoàn thành nhiệm vụ chỉ cộng Điểm Gen và thêm Mẫu Phôi vào kho chờ; tuyệt đối **không** tự trang bị bộ phận, **không** mở sẵn kỹ năng chủ động trước khi sinh sản, và **không** tự gán kỹ năng vào 3 ô hành động.
- Nâng cấp nhánh gen bị động (`upgradeGene`) yêu cầu người chơi đã từng cấy ít nhất 1 bộ phận thuộc họ gen nguồn tương ứng qua Sinh Sản.
- Giao diện Sinh Sản (`#reproModal`) được thiết kế lại dạng thẻ trực quan cho phép chọn 1 Mẫu Phôi trong 4 khe (`Head`, `Body`, `Wings`, `Tail`) để cấy sang đời con.

### 2. Quái & Boss mạnh theo Người Chơi (`PowerScore` & `ThreatTier`)
- Bổ sung `getPowerAssessment()` trong `js/hybrid_system.js` tính `PowerScore` dựa trên cấp trưởng thành hiện tại, số lần sinh sản tích lũy, số lượng & phẩm chất bộ phận đã cấy, kỹ năng chủ động đang gắn và tổng cấp đột biến gen.
- Hệ số máu, sát thương, tốc độ chạy, kích thước và lượng EP thưởng của toàn bộ quái/Boss tự động tăng theo `PowerScore`, đảm bảo quái không còn bị yếu đi ngay cả khi người chơi vừa sinh sản về 0 EP.

### 3. Kiểm soát chặt Spawn Quái & Dây Xích Lãnh Thổ
- Khóa trần cứng quần thể `populationCap: 24`, mục tiêu quái lang thang `roamingTarget: 9`, tối đa `3` con mỗi loài, tối đa `3` quái trong cụm bán kính `28m`, và vùng an toàn `24m` quanh Tổ Nhà.
- Gắn neo lãnh thổ `homeAnchor` cho toàn bộ Boss và cư dân canh tổ (`12m` tuần tra, `26m` truy đuổi tối đa rồi tự rút về tổ), chấm dứt tình trạng quái spawn mất kiểm soát hoặc dồn cục ở giữa bản đồ.

### 4. Nâng cấp Boss Thủ Lĩnh Đa Kỹ Năng & Cuồng Nộ
- Tăng chỉ số Thủ Lĩnh (`HP ×3.8`, `ATK ×1.75`) và bổ sung cơ chế **Cuồng Nộ Giai Đoạn 2** ở ngưỡng `≤ 55% HP` (`+28% ATK`, `+18% Tốc độ`, giảm `32%` hồi chiêu).
- Bổ sung các hình thái chiêu thức mới (`fan_projectiles`, `meteor_barrage`, `leap_slam`, `shield_burst`, `spawnFlamePool`, `shockChain`) và bộ xoay chiêu đa tầm đánh cho từng loài Boss cùng Giống Lai đã lưu.
- Thêm **Thanh Máu Boss (`#bossHudBanner`)** kèm hiển thị Lá Chắn ở chính giữa phía trên màn hình.

### 5. Mở rộng Cơ Chế Game, Khe `Tail` & 3 Loài Phi Sinh Vật Nguyên Tố
- Mở rộng lên **15 bộ phận lai** qua **4 khe cơ thể (`Head`, `Body`, `Wings`, `Tail`)**, **12 nhánh đột biến gen bị động**, và **17 nhiệm vụ xoay vòng**.
- Thêm 3 thực thể **Phi Sinh Vật Nguyên Tố** tự động trồi Tổ Nguyên Tố lên bản đồ khi người chơi đạt ngưỡng `Bậc Nguy Hiểm`:
  - **Ếch Lửa Dung Nham (`magma_frog` — Bậc 2+)**: phun lửa hình nón để lại thảm dung nham cháy, ném cầu lửa và nhảy dậm dung nham.
  - **Cự Thạch Băng Giá (`frost_golem` — Bậc 3+)**: bắn quạt 5 mảnh băng gây cộng dồn **Tê Cóng → Đóng Băng** và bật **Khiên Băng Phản Chấn**.
  - **Tinh Linh Bão Điện (`storm_construct` — Bậc 4+)**: lướt tia chớp xuyên mục tiêu, phóng **Hồ Quang Điện Giật** nảy lan và triệu hồi **Mưa Thiên Lôi**.
- Tái tạo bảng thiết kế chi tiết 7 sheet tại `docs/co_che_dong_lai_gen.xlsx`.

### 6. Vẽ lại 74 Ảnh Sprite PNG & Xuất Lại Toàn Bộ JSON Theo Chuẩn `Bone_Animator_Studio.html` (v23)
- Bổ sung `tests/build_studio_assets.js` dựng lại toàn bộ 74 sprite bộ phận 4 hướng có đổ bóng khối 3D và hiệu ứng phát sáng nguyên tố trong `assets/sprites/`.
- Xuất mới `assets/evo_creature_studio_project.json`, `assets/species_armor_project.json`, `assets/species_venom_project.json`, `js/creature_data.js`, `js/species_armor.js`, `js/species_venom.js` khớp tuyệt đối chuẩn `BoneAnimatorStudioWeb` v2 của `Bone_Animator_Studio.html` (đủ khóa `{x, y, a, l, ease}`, `ZWorld 126..174`, `GroupBlocks` độc lập không trùng ID block).
