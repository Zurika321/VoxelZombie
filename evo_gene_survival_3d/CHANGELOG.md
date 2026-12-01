# CHANGELOG — Evo Gene Survival 3D

## Bản dòng lai gen

- Thêm `js/hybrid_system.js`: cá thể chính dùng rig proto và phối đầu/thân/cánh từ bộ phận mở bằng nhiệm vụ săn. Bộ nhiệm vụ luôn có ba ô, làm mới mỗi 5 phút; hiếm/sử thi có hạn 10/15 phút.
- Săn bọ cứng, bọ cạp, thú sừng, sinh vật bay và loài nhỏ khác để nhận bộ phận và điểm gen. Mở 7 bộ phận, tự gắn tối đa 3 kỹ năng chủ động, chọn hiệu ứng đánh thường; thêm các đòn Bay, Lao cánh, Tái sinh, Gầm đẩy lùi, Bào tử bùng nổ và Lao nhanh.
- Thêm tổ nhà có cư dân và thủ lĩnh đồng tộc. Các tổ loài khác có thủ lĩnh và cư dân. Giống lai của player có ít nhất 2 kỹ năng chủ động sẽ được lưu; tối đa 3 giống lai gần nhất sinh tổ, cư dân và thủ lĩnh ở đời sau.
- Sinh sản không chọn loài: EP về 0, mỗi lần sinh sản tăng 3,5% HP/ATK đến tối đa 50%; giữ gen, bộ phận và kỹ năng. Chết vẫn giữ 80% EP và toàn bộ điểm gen; mỗi đời sinh seed mới.
- Bổ sung biến thể `Không Vũ Khí` trong GroupBlock `Weapon` của nhân vật gốc và dữ liệu JSON nhập lại Studio, không thay ID block/bone. Player và enemy đều ẩn vật cầm tay.
- Cập nhật `index.html`, `css/style.css`, `js/app.js`, dữ liệu mẫu và hướng dẫn. Thêm `tests/hybrid_logic.js` và `tests/boot_stub.js` để kiểm tra vòng đời, lưu, ba nhiệm vụ, tổ/boss và giao diện khởi tạo.

## Bản V2 trước đó

## 1. Nơi chứa hằng số cân bằng
- **`js/balance_config.js`**: Tập trung toàn bộ các hằng số cân bằng của game:
  - `BALANCE_CONFIG.REPRODUCTION`: Mốc EP đời hiện tại (`minLifeEP: 200`), ngưỡng độ no (`minHunger: 60`), bán kính đứng gần Tổ Sinh Sản (`nestRadius: 6.0`), thời gian không bị sát thương (`noDamageSeconds: 5.0`), số mẫu gen mở loài mới (`speciesUnlockSamples: 3`), số mẫu gen mở đột biến (`mutationSourceSamples: 2`), số đột biến bị động tối đa mang theo khi đổi loài (`maxPortableOnSwitch: 3`), và trần đột biến khi giữ loài (`maxMutationsSameSpecies: 5`).
  - `BALANCE_CONFIG.AI_PURSUIT`: Thời gian gầm cảnh báo (`alertDuration: 0.6s`), kiên nhẫn tối đa theo hệ ăn (`omnivore: 8s`, `carnivore: 9s`, `apex: 14s`, nhân ngẫu nhiên `0.8–1.2`), cộng kiên nhẫn khi đánh trúng (`+1.5s`, trần `1.3×max`), thể lực đuổi (`100`, tiêu hao `14/giây`, hồi `20/giây`), thời gian thở dốc (`pantDuration: 3.0s`), tốc độ đuổi (`×1.05`), tầm phát hiện/mất dấu (`22m` / `28m`), giới hạn quãng đuổi từ điểm xuất phát (`30m`), thời gian hồi phục bỏ cuộc (`recoverDuration: 20s`, đánh lại chỉ còn `50%` kiên nhẫn), và ngưỡng máu bỏ chạy (`< 30% HP` chạy `8s`).
  - `BALANCE_CONFIG.SKILLS`: Toàn bộ thông số hình dạng vùng đánh (`cone`, `circle`, `linear_projectile`, `arc_projectile`, `trap`, `dash_capsule`), sát thương (`atkMult`), thời gian ra đòn (`windup`), hồi chiêu (`cooldown`), thể lực (`staminaCost`), và hiệu ứng trạng thái cho 3 loài người chơi (`proto`, `venom`, `armor`) và quái AI.

## 2. Danh sách file đã thêm mới và chỉnh sửa
### File thêm mới (Prompt A & Prompt B)
- `js/balance_config.js`: Bảng thông số cân bằng tập trung.
- `js/combat_shapes.js`: Các hàm kiểm tra va chạm hình học trên mặt phẳng XZ (`hitCircle`, `hitCone`, `hitCapsule`).
- `tests/combat_shapes.html`: Trang kiểm thử tự động các ca biên cho `hitCone`, `hitCapsule`, `hitCircle`.
- `js/species_venom.js` & `assets/species_venom_project.json` & `assets/species_venom_meta.json`: Gói bộ xương, 13 ảnh PNG riêng, animation `Sweep` (quét đuôi) và tọa độ `muzzle` cho loài **Bọ Cạp Độc Đầm Lầy (`venom`)**.
- `js/species_armor.js` & `assets/species_armor_project.json` & `assets/species_armor_meta.json`: Gói bộ xương, 13 ảnh PNG riêng, 3 animation mới (`Dash`, `Throw`, `Stomp`) và tọa độ `muzzle` cho loài **Giáp Thú Sừng Đá (`armor`)**.
- `assets/species_proto_meta.json`: Tọa độ `muzzle` và bán kính chân cho loài khởi đầu **Nguyên Thuỷ (`proto`)**.
- `CHANGELOG.md`: Tài liệu liệt kê thay đổi và cấu trúc cân bằng.

### File đã nâng cấp
- `js/animator_runtime.js`: Nạp trước (`preload`) cả 3 gói bộ xương loài (`proto`, `venom`, `armor`) khi khởi động, hỗ trợ fallback `GroupBlock` khi chưa có gói riêng, tự động rơi về `Attack` nếu thiếu animation, và tính điểm xuất phát đạn/telegraph từ `muzzle`.
- `js/evolution_genes.js`:
  - Thay hệ GP cũ bằng `SPECIES_CATALOG` (3 loài chơi được + tắt cờ `enabled: false` cho loài bay/quang trùng) và `MUTATION_CATALOG` (4 đột biến `portable` mang theo mọi loài + 4 đột biến gắn riêng loài `venom`/`armor`).
  - Tách biệt `samples[geneKey]` (mẫu gen thu trong đời hiện tại, mất khi chết) và `inheritedMutations` (đột biến đã giải mã qua sinh sản, giữ nguyên khi chết).
  - Triển khai quy trình Sinh Sản 2 bước và đổi khóa lưu sang `EVO_GENE_SURVIVAL_3D_SAVE_V2` (tự động bỏ qua save V1 và báo toast).
- `js/app.js`:
  - Hệ thống Telegraph cảnh báo dưới đất có `windup` cho mọi đòn đánh của người chơi và quái; đạn thẳng để lại vùng độc (`groundZone`), đạn cong parabol (`arcProjectile`), bẫy mìn (`trap`), và dash thật qua nhiều frame (`hitCapsule`).
  - Chuỗi trạng thái AI hữu hạn (`wander/forage → alert → chase → panting/disengage → recover`), `omnivore` chỉ phản công khi bị đánh, và phím `F3` bật/tắt lớp debug AI.
- `index.html` & `css/style.css`: Giao diện Modal Sinh Sản 2 bước, Tab 2 đổi thành `"Loài & Đột Biến"`, và hiển thị rõ lý do thiếu điều kiện trên nút Sinh Sản.
