# Sinh tồn tiến hoá: dòng lai gen & thức tỉnh nguyên tố (V3)

Chạy `index.html` trên máy chủ tĩnh, ví dụ `python -m http.server 8000`, rồi mở `http://localhost:8000`.

## Luật chơi cốt lõi (Đã nâng cấp toàn diện)

- **Quy tắc cấy ghép 2 bước bắt buộc**:
  1. Hoàn thành nhiệm vụ trên bảng nhiệm vụ (3 ô xoay vòng mỗi 5 phút) **chỉ nhận Điểm Gen + Mẫu Phôi Bộ Phận (`unlockedParts`)**, tuyệt đối **không** tự gắn bộ phận lên người và **không** tự mở hay tự gán kỹ năng vào ô chiến đấu.
  2. Khi đủ điều kiện Sinh Sản tại **Tổ Nhà** (`≥ 200 EP` đời này, `No ≥ 60%`, `5 giây` không chịu sát thương, bán kính `6m`), người chơi mới chọn **1 Mẫu Phôi** để cấy vào 1 trong 4 khe cơ thể (`Đầu`, `Thân`, `Cánh`, `Đuôi/Lõi`) cho đời con.
  3. Sau khi bộ phận đã cấy lên cơ thể đời con, người chơi mở **Hồ sơ `[C]`** để tự chọn hiệu ứng đánh thường và gán tối đa 3 kỹ năng chủ động vào các ô `[2]`, `[3]`, `[4]`.
  4. Các nhánh **Đột Biến Gen bị động** (12 nhánh) cũng yêu cầu đã từng cấy bộ phận thuộc họ gen nguồn tương ứng khi Sinh Sản mới có thể nâng cấp bằng Điểm Gen.
- **Quái & Boss mạnh lên động theo `PowerScore` của người chơi**:
  - Sức mạnh thế giới (`Bậc Nguy Hiểm 1 → 6+`) tính tổng hợp từ cấp trưởng thành, số lần sinh sản, số bộ phận sinh học/nguyên tố đã cấy, kỹ năng đang gắn và cấp đột biến gen. Nhờ vậy ngay cả sau khi sinh sản (EP đời mới về `0`), quái và Boss vẫn giữ nhịp thử thách tương xứng.
- **Thức tỉnh các loài Phi Sinh Vật Nguyên Tố ở bậc sức mạnh cao**:
  - **Bậc Nguy Hiểm 2+**: xuất hiện **Ếch Lửa Dung Nham (`magma_frog`)** biết phun lửa hình nón trải thảm dung nham, ném cầu lửa và nhảy dậm dung nham.
  - **Bậc Nguy Hiểm 3+**: xuất hiện **Cự Thạch Băng Giá (`frost_golem`)** bắn chùm mảnh băng gây **Tê Cóng → Đóng Băng** và dựng **Khiên Băng Phản Chấn**.
  - **Bậc Nguy Hiểm 4+**: xuất hiện **Tinh Linh Bão Điện (`storm_construct`)** lướt tia chớp xuyên thấu, phóng **Hồ Quang Điện Giật** nảy dây chuyền và gọi **Mưa Thiên Lôi**.
- **Kiểm soát chặt mật độ Spawn & Dây xích lãnh thổ**:
  - Trần cứng toàn bản đồ `24` cá thể (`9` quái lang thang, tối đa `3` cá thể mỗi loài, tối đa `3` quái trong bán kính `28m`, vùng an toàn `24m` quanh Tổ Nhà).
  - Cư dân canh tổ và Thủ Lĩnh có dây xích lãnh thổ (`12m` tuần tra, `26m` truy đuổi tối đa) nên không bao giờ đi lạc hay dồn cục giữa bản đồ.
- **Boss Thủ Lĩnh đa kỹ năng & Cuồng Nộ**:
  - Thủ lĩnh có `HP ×3.8`, `ATK ×1.75`, xoay tua 3–4 kỹ năng diện rộng (`Mưa Đá`, `Nhảy Nghiền Nát`, `Phun Hỏa Ngục`, `Mưa Độc 7 Tia`, `Pháo Đài Khiên Băng`, `Mưa Thiên Lôi`) kèm **Thanh Máu Boss** trên đỉnh màn hình và trạng thái **Cuồng Nộ** khi `HP ≤ 55%`.
- **Chuẩn JSON & Sprite 4 hướng `Bone_Animator_Studio.html` (v23)**:
  - Toàn bộ 74 ảnh sprite PNG 3D shading trong `assets/sprites/` và các gói JSON `assets/*.json`, `js/creature_data.js`, `js/species_*.js` tuân thủ nghiêm ngặt schema `BoneAnimatorStudioWeb` v2 (4 hướng `down/up/left/right`, 10 xương gồm `duoi_loi`, 27 block ảnh `ZWorld 126..174`, 5 `GroupBlocks` loại trừ nhau `Head/Body/Wings/Tail/Weapon`, đầy đủ khóa `{x, y, a, l, ease}`).

## File chính

- `js/balance_config.js`: thông số cân bằng, kỹ năng nguyên tố, bộ chiêu Boss, giới hạn spawn và `PowerScore`.
- `js/evolution_genes.js`: 8 nguồn gen, 12 nhánh đột biến bị động, 10 loài sinh học & phi sinh vật.
- `js/hybrid_system.js`: 15 bộ phận lai qua 4 khe cơ thể, quy tắc cấy khi Sinh Sản, 17 nhiệm vụ xoay vòng và lưu V3.
- `js/animator_runtime.js`: runtime đọc/xuất gói xương chuẩn `Bone_Animator_Studio.html` (v23).
- `js/app.js`: chiến đấu nguyên tố, AI lãnh thổ, Boss đa kỹ năng, HUD Bậc Nguy Hiểm & giao diện Sinh Sản.
- `docs/co_che_dong_lai_gen.xlsx`: bảng thiết kế chi tiết 7 sheet của toàn bộ cơ chế game.
- `tests/build_studio_assets.js` & `tests/build_design_excel.py`: script tái tạo trọn bộ PNG/JSON chuẩn Studio v23 và file Excel thiết kế.
- `tests/hybrid_logic.js` & `tests/boot_stub.js`: kiểm thử tự động vòng đời, cấy ghép sinh sản, kiểm soát spawn, scaling quái và schema JSON Studio.
