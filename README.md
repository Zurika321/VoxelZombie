# Voxel Zombie Survival 3D — bản 1.5

## Chạy

Đứng trong thư mục chứa `index.html`, chạy `python3 -m http.server 8000`, sau đó mở `http://localhost:8000/index.html`. Ba trang `index.html`, `admin.html` và `play.html` dùng chung origin để chia sẻ bản lưu trên trình duyệt. File HTML tên cũ tự chuyển về `index.html`.

Game cần có Internet để tải Three.js và Tailwind CSS từ CDN. Bản lưu nằm trong `localStorage` của đúng origin; chuyển sang cổng hoặc tên miền khác sẽ có bộ nhớ khác. Xuất JSON tại trang chính trước khi đổi máy hoặc xóa dữ liệu trình duyệt.

## Cách chơi

- Máy tính: WASD đi, Space nhảy, kéo trên nửa phải canvas để nhìn, nhấp trái đánh, giữ trái đập khối, nhấp phải đặt khối, E mở chế tạo.
- Điện thoại: nút WASD bên trái để đi; vuốt nửa phải canvas để nhìn; các nút Đánh, Đặt, Đập, Nhảy bên phải. Giữ Đập đủ tiến độ để hoàn thành. Nút 🔔 góc trái bật/tắt thông báo, ⓘ mở bảng thông tin.
- Đèn trong căn cứ và đèn người chơi đặt tạo bán kính an toàn nhỏ: zombie tiếp cận sẽ lùi lại. Thu thập gỗ và đá chế cúp; cúp đào đá nền và quặng. Đất đào được nhưng không cho XP, quặng/tài nguyên tự nhiên cho XP; zombie sinh ban đêm và mạnh dần theo số đêm.
- Mỗi ô tải rộng 8×8 khối; một Zone trải dài qua nhiều ô và thay đổi kích thước theo seed. Sáu Zone mặc định: trú ẩn, rừng, đồi quặng, rừng tuyết, đầm lầy, hoa anh đào. Admin chỉnh loại địa mạo được phép và kích thước Zone.

## Dữ liệu, phiên bản và kiểm tra

Chỉ lưu seed, tiến trình và các thay đổi ở từng tọa độ. Khối mặc định và Zone được sinh từ code. Nếu mở bản lưu tạo bằng thuật toán map cũ, game lưu bản dự phòng trước khi chuyển; khối người chơi chỉnh giữ tọa độ, nên có thể bị lệch tương quan với địa hình mới. Nên xuất JSON trước khi mở bản lưu cũ.

Chạy `node tests/world.test.cjs` để kiểm tra seed, độ liên tục mép ô, phạm vi Zone, địa mạo được phép, bản lưu delta, khai thác/đặt khối, cấp và đêm zombie. Kết quả kiểm tra logic không thay thế kiểm thử hình ảnh trên thiết bị thật.
