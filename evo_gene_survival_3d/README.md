# Sinh tồn tiến hoá: dòng lai gen

Chạy `index.html` trên máy chủ tĩnh, ví dụ `python -m http.server 8000`, rồi mở `http://localhost:8000`.

## Luật chơi

- Nhân vật chính luôn là một dòng lai. Săn các loài và hoàn thành ba nhiệm vụ để nhận bộ phận và điểm gen. Nhiệm vụ thường hết hạn sau 5 phút, hiếm sau 10 phút, sử thi sau 15 phút. Bảng làm mới mỗi 5 phút.
- Hồ sơ cho gắn đầu/thân/cánh, gắn ba kỹ năng chủ động và chọn hiệu ứng đánh thường. Nâng nhánh gen bằng điểm gen khi đã mở bộ phận nguồn; các bị động có hiệu lực ngay.
- Tổ đầu tiên là nhà của dòng lai; các tổ khác có cư dân và thủ lĩnh. Tối đa ba giống lai hợp lệ gần nhất cũng có tổ và thủ lĩnh ở seed mới.
- Sinh sản ở tổ nhà khi đạt 200 EP đời này, no ít nhất 60%, an toàn 5 giây. Sinh sản đặt EP về 0, tăng số lần sinh sản và thưởng HP/ATK 3,5% mỗi lần, tối đa 50%. Giữ gen, bộ phận và kỹ năng. Cá thể có ít nhất hai kỹ năng chủ động được lưu thành loài mới.
- Chết mất 20% tổng EP, giữ 80%, điểm gen và bộ phận. Mỗi đời có seed mới; diện tích bản đồ cố định.
- Nhân vật dùng JSON BoneAnimatorStudioWeb v2 và ảnh PNG. Nhóm `Weapon` có biến thể mặc định `Không Vũ Khí` để ẩn vật cầm tay mà vẫn giữ ID và ảnh gốc phục vụ nhập lại Studio.

## File chính

- `js/hybrid_system.js`: bộ phận, nhiệm vụ, nhánh gen, lưu và sinh sản.
- `js/app.js`: chiến đấu, cư dân, thủ lĩnh, HUD và trang bị kỹ năng.
- `js/world_3d.js`: địa hình mesh, ba vùng sinh thái, thức ăn và vị trí tổ.
- `assets/evo_creature_studio_project.json`: nhân vật mặc định có thể nhập lại Studio.
- `tests/hybrid_logic.js`: chạy `node tests/hybrid_logic.js` để kiểm tra vòng đời và dữ liệu lưu.

Bản lưu V2 được đọc; player từng đổi loài trở về dòng lai proto, giữ EP và nhánh đột biến tương thích. Bộ Studio gốc được giữ riêng.
