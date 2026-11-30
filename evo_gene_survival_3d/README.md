# Sinh Tồn Tiến Hoá & Đột Biến Gen 3D (Bone Animator Studio Edition)

## 1. Cấu trúc thư mục độc lập (`evo_gene_survival_3d/`)
- `index.html`: Trang chạy game chính.
- `css/style.css`: Giao diện HUD, 4 nút hành động, Joystick ảo và bảng Cây Đột Biến Gen trên PC & Mobile.
- `js/creature_data.js`: Gói dữ liệu nhân vật mặc định (`BoneAnimatorStudioWeb` v2) nhúng 35 ảnh PNG thật.
- `js/animator_runtime.js`: Bộ giải Forward Kinematics 4 hướng (`down`, `up`, `left`, `right`), đồng bộ `GroupBlock` (`Head`, `Body`, `Wings`, `Weapon`) và cầu nối Xuất/Nhập JSON với `Bone_Animator_Studio.html`.
- `js/world_3d.js`: Thế giới 3D địa hình mesh tam giác mượt có độ dốc tự nhiên, 3 vùng sinh thái theo seed cố định diện tích, biến cố thời tiết và đặt chân sinh vật 2D bám sát mặt đất 3D.
- `js/evolution_genes.js`: Hệ thống Tiến Trình Tiến Hoá (EP) tách biệt Tiến Trình Gen (GP), kế thừa 80% khi chết (-20% thoái hoá) và 100% khi sinh sản sang seed mới, chống farm điểm gen tại chỗ, kỹ năng bị động tự động (`Kháng Độc 10%`) và 4 ô hành động (1 Đánh thường + 3 Kỹ năng chủ động).
- `assets/evo_creature_studio_project.json`: File JSON nhân vật nhập trực tiếp được vào `Bone_Animator_Studio.html`.
- `assets/sprites/*.png`: Toàn bộ 35 tệp ảnh sprite PNG thật của các biến thể bộ phận sinh vật.
