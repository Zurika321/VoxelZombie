# -*- coding: utf-8 -*-
"""
Script tạo bảng thiết kế chi tiết cơ chế game Evo Gene Survival 3D:
docs/co_che_dong_lai_gen.xlsx
"""
import os
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter


def style_sheet(ws, title_text, headers, rows, col_widths):
    thin = Side(border_style="thin", color="334155")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    title_fill = PatternFill("solid", fgColor="0F172A")
    header_fill = PatternFill("solid", fgColor="115E59")
    zebra_even = PatternFill("solid", fgColor="F8FAFC")
    zebra_odd = PatternFill("solid", fgColor="ECFEFF")
    elem_fill = PatternFill("solid", fgColor="FFF7ED")

    ws.append([None] * len(headers))
    ws.append([title_text] + [None] * (len(headers) - 1))
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(headers))
    title_cell = ws.cell(row=2, column=1)
    title_cell.font = Font(name="Segoe UI", size=14, bold=True, color="5EEAD4")
    title_cell.fill = title_fill
    title_cell.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 28

    ws.append([None] * len(headers))
    ws.append(headers)
    header_row = 4
    ws.row_dimensions[header_row].height = 24
    for c_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=header_row, column=c_idx)
        cell.font = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border

    for r_offset, row_vals in enumerate(rows):
        r_idx = header_row + 1 + r_offset
        ws.append(list(row_vals))
        row_text = " ".join(str(x) for x in row_vals if x is not None)
        is_elem = any(k in row_text for k in ["Phi sinh vật", "magma_frog", "frost_golem", "storm_construct", "Dung Nham", "Băng Giá", "Bão Điện"])
        fill = elem_fill if is_elem else (zebra_even if r_offset % 2 == 0 else zebra_odd)
        ws.row_dimensions[r_idx].height = 24
        for c_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.font = Font(name="Segoe UI", size=10, bold=(c_idx == 1), color="0F172A")
            cell.fill = fill
            cell.alignment = Alignment(
                horizontal="center" if isinstance(cell.value, (int, float)) else "left",
                vertical="center",
                wrap_text=True,
            )
            cell.border = border

    ws.freeze_panes = "A5"
    for idx, width in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = width


def build_workbook(out_path):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    # 1. Cơ chế chính
    ws1 = wb.create_sheet("Cơ chế chính")
    style_sheet(
        ws1,
        "Vòng chơi Tiến Hoá Dòng Lai Gen & Thức Tỉnh Nguyên Tố (Bản Mở Rộng V3)",
        ["Cơ chế", "Giá trị / Ngưỡng", "Quy tắc vận hành chi tiết"],
        [
            ("Nhân vật điều khiển", "1 Dòng lai duy nhất", "Người chơi điều khiển cá thể dòng lai nguyên thuỷ, thu thập Mẫu Phôi bộ phận của cả loài sinh học lẫn loài phi sinh vật nguyên tố."),
            ("Khe bộ phận cơ thể", "4 Khe (Đầu, Thân, Cánh, Đuôi/Lõi)", "Mở rộng thêm khe thứ 4 (Tail / Lõi Nguyên Tố). Vật cầm tay (Weapon) luôn ẩn bằng biến thể 'Không Vũ Khí'."),
            ("Quy tắc mở khóa 2 bước (Bắt buộc)", "Nhiệm vụ -> Mẫu Phôi -> Sinh Sản mới Cấy", "Hoàn thành nhiệm vụ CHỈ nhận Điểm Gen + Mẫu Phôi (unlockedParts), tuyệt đối KHÔNG tự gắn bộ phận hay mở kỹ năng ngay. Chỉ khi Sinh Sản tại Tổ Nhà mới chọn cấy 1 mẫu lên đời con."),
            ("Gán kỹ năng chủ động", "Thủ công trong Hồ sơ [C]", "Sau khi bộ phận được cấy qua Sinh Sản, kỹ năng của bộ phận đó mới mở trong Hồ sơ [C] để người chơi tự chọn gắn vào 3 ô chủ động [2][3][4]. Không bao giờ tự điền ô kỹ năng."),
            ("Điều kiện nâng Đột Biến Gen", "Đã từng cấy họ bộ phận nguồn", "Chỉ nâng được nhánh gen bị động khi đã từng cấy ít nhất 1 bộ phận thuộc họ gen đó trong lúc Sinh Sản + đủ Điểm Gen (2 + 2 × cấp hiện tại, tối đa cấp 3)."),
            ("Bảng nhiệm vụ xoay vòng", "3 nhiệm vụ / chu kỳ 300s", "Luôn có 3 nhiệm vụ hoạt động; nhiệm vụ mới tự lọc theo Bậc Nguy Hiểm (ThreatTier) hiện tại của người chơi."),
            ("Độ hiếm nhiệm vụ", "Thường (300s) / Hiếm (600s) / Sử thi (900s)", "Thưởng lần lượt +2 / +4 / +7 Điểm Gen kèm 1 Mẫu Phôi bộ phận đặc trưng."),
            ("Sinh sản tại Tổ Nhà", "≥ 200 EP đời này, No ≥ 60%, An toàn 5s", "Đứng trong bán kính 6m của Tổ Nhà để mở bảng Sinh Sản & Chọn Cấy 1 Mẫu Phôi cho thế hệ kế tiếp."),
            ("Kế thừa sau Sinh Sản", "EP về 0; +3,5% HP & ATK vĩnh viễn/lần", "Tích lũy tối đa +50% HP/ATK gốc; giữ nguyên Điểm Gen, Đột Biến bị động, Bộ Phận đã cấy và sang Seed mới."),
            ("Lưu Giống Lai Thủ Lĩnh", "Gắn ≥ 2 kỹ năng chủ động khi Sinh Sản", "Lưu tối đa 3 giống lai gần nhất; ở các đời sau chúng lập tổ riêng kèm Thủ Lĩnh sử dụng toàn bộ bộ kỹ năng đã lưu."),
            ("Hình phạt khi Chết", "Mất 20% tổng EP, mất mẫu thô chưa giải mã", "Giữ 80% EP, giữ nguyên Điểm Gen, Đột Biến đã nâng và các Bộ Phận đã cấy từ những lần sinh sản trước."),
            ("Điểm Sức Mạnh (PowerScore)", "Stage×6 + SinhSản×8 + BộPhận(11..15) + Skill×5 + Gen×4", "Đo chính xác sức mạnh tổng hợp của người chơi (kể cả ngay sau khi Sinh Sản lúc EP về 0) để quái và Boss luôn mạnh tương xứng."),
            ("Bậc Nguy Hiểm Thế Giới (ThreatTier)", "Tier 1 -> Tier 6 (mỗi 18 PowerScore)", "Tăng đồng thời HP, ATK, Tốc độ, Kích thước và EP rơi ra của toàn bộ quái hoang dã và Thủ Lĩnh."),
            ("Thức tỉnh Loài Phi Sinh Vật", "Tier 2 / Tier 3 / Tier 4+", "Tier 2 mở Ếch Lửa Dung Nham (phun lửa, nhảy dung nham); Tier 3 mở Cự Thạch Băng Giá (mảnh băng, đóng băng, khiên băng); Tier 4 mở Tinh Linh Bão Điện (biến ảnh sét, mưa thiên lôi)."),
            ("Hiệu ứng Nguyên Tố mới", "Thiêu Đốt / Tê Cóng -> Đóng Băng / Điện Giật", "Thiêu Đốt rút máu cộng dồn (tối đa 5 tầng); đủ 3 tầng Tê Cóng sẽ Đóng Băng choáng cứng 1.35s; Điện Giật nảy sát thương lan qua 3 mục tiêu gần kề."),
            ("Kiểm soát Spawn Quần Thể", "Trần cứng 24 cá thể (9 quái lang thang)", "Giới hạn tối đa 3 cá thể mỗi loài lang thang, tối đa 3 quái trong cụm bán kính 28m, và vùng an toàn 24m quanh Tổ Nhà."),
            ("Dây xích lãnh thổ Tổ (Leash)", "Tuần tra 12m • Truy đuổi tối đa 26m", "Cư dân canh tổ và Thủ Lĩnh luôn quay về neo tổ khi vượt 26m, triệt tiêu hoàn toàn lỗi quái tụ tập hỗn loạn giữa bản đồ."),
            ("Boss Thủ Lĩnh Đa Kỹ Năng", "HP ×3.8 • ATK ×1.75 • Cuồng Nộ ≤ 55% HP", "Mỗi Boss sở hữu 3–4 chiêu diện rộng riêng; dưới 55% HP vào trạng thái Cuồng Nộ (+28% ATK, +18% Tốc chạy, giảm 32% hồi chiêu) và hiển thị Thanh Máu Boss giữa màn hình."),
            ("Chuẩn JSON Nhân Vật", "BoneAnimatorStudioWeb v2 (Studio v23)", "Đầy đủ 4 hướng down/up/left/right, 10 xương (thêm duoi_loi), 27 block ảnh PNG 3D shading, ZWorld 126..174, 5 GroupBlocks độc lập và đủ khóa {x, y, a, l, ease}."),
        ],
        [30, 30, 88],
    )

    # 2. Nhiệm vụ (17 nhiệm vụ)
    ws2 = wb.create_sheet("Nhiệm vụ")
    style_sheet(
        ws2,
        "Danh sách 17 Nhiệm Vụ Mẫu Phôi Xoay Vòng (Sinh Học & Phi Sinh Vật Nguyên Tố)",
        ["Tên nhiệm vụ", "Loại mục tiêu", "Mã mục tiêu", "Số lượng", "Độ hiếm", "Bậc Nguy Hiểm tối thiểu", "Mẫu phôi mở khóa", "Điểm gen", "Hạn (giây)"],
        [
            ("Săn bọ cứng lấy vỏ", "Hạ gục loài", "armored_beetle", 2, "thường", 1, "beetle_shell (Mai Thiết Giáp)", 2, 300),
            ("Săn bọ cạp thu nanh độc", "Hạ gục loài", "venom_stalker", 2, "thường", 1, "scorpion_head (Đầu Nanh Độc)", 2, 300),
            ("Săn bọ cạp thu chóp đuôi", "Hạ gục loài", "venom_stalker", 3, "hiếm", 1, "scorpion_stinger_tail (Đuôi Chích Kịch Độc)", 4, 600),
            ("Săn mầm thảo thu tuyến sinh", "Hạ gục loài", "herb_grazer", 3, "thường", 1, "grazer_glands (Thân Mầm Sinh)", 2, 300),
            ("Chinh phục thú sừng", "Hạ gục loài", "horn_predator", 2, "hiếm", 1, "beetle_horn (Đầu Sừng Thiết Giáp)", 4, 600),
            ("Săn thú sừng lấy chùy đuôi", "Hạ gục loài", "horn_predator", 2, "hiếm", 1, "spiked_club_tail (Đuôi Chùy Gai Đá)", 4, 600),
            ("Thu cánh chuồn quang học", "Hạ gục loài", "skywing_hunter", 2, "hiếm", 1, "sky_wings (Cánh Chuồn Quang Học)", 4, 600),
            ("Thu tuyến bào tử đầm lầy", "Hạ gục loài", "mire_spore", 2, "thường", 1, "scorpion_body (Thân Tuyến Độc)", 2, 300),
            ("Thu cánh màng bọ tinh thể", "Hạ gục loài", "crystal_mite", 3, "hiếm", 1, "bat_wings (Cánh Dơi Huyết Giáp)", 4, 600),
            ("Thu lượm thực vật giàu gen", "Thu hoạch", "food", 5, "thường", 1, "grazer_glands (Thân Mầm Sinh)", 2, 300),
            ("Đánh bại Thủ Lĩnh Tổ Hoang", "Hạ Boss", "boss", 1, "sử thi", 1, "beetle_horn (Đầu Sừng Thiết Giáp)", 7, 900),
            ("Săn Ếch Lửa thu hàm phun hỏa", "Hạ Phi sinh vật", "magma_frog", 2, "hiếm", 2, "magma_frog_head (Đầu Ếch Dung Nham)", 5, 600),
            ("Tách lò phản ứng Ếch Dung Nham", "Hạ Phi sinh vật", "magma_frog", 2, "hiếm", 2, "magma_core_body (Thân Lò Nham Thạch)", 5, 600),
            ("Thu đuôi mìn nham thạch", "Hạ Phi sinh vật", "magma_frog", 3, "hiếm", 2, "flame_salamander_tail (Đuôi Lửa Nham Tinh)", 5, 600),
            ("Đập vỡ đầu Cự Thạch Băng Giá", "Hạ Phi sinh vật", "frost_golem", 2, "hiếm", 3, "frost_golem_head (Đầu Cự Thạch Băng)", 6, 600),
            ("Chiếm giáp vĩnh cửu Cự Thạch Băng", "Hạ Phi sinh vật", "frost_golem", 2, "sử thi", 3, "frost_crystal_body (Giáp Tinh Thể Hàn Băng)", 7, 900),
            ("Thu đôi cánh & lõi Tinh Linh Bão Điện", "Hạ Phi sinh vật", "storm_construct", 2, "sử thi", 4, "storm_arc_wings (Cánh Hồ Quang Bão Điện)", 8, 900),
            ("Hạ Thủ Lĩnh Cổ Đại lấy Tụ Điện Đuôi", "Hạ Boss", "boss", 1, "sử thi", 4, "storm_capacitor_tail (Lõi Đuôi Tụ Sét)", 8, 900),
        ],
        [30, 16, 18, 10, 12, 16, 30, 12, 12],
    )

    # 3. Bộ phận và kỹ năng (15 bộ phận khớp chính xác mã trong js/hybrid_system.js)
    ws3 = wb.create_sheet("Bộ phận và kỹ năng")
    style_sheet(
        ws3,
        "15 Bộ Phận Lai Cấy Ghép Qua 4 Khe Cơ Thể (Sinh Học & Nguyên Tố Phi Sinh Vật)",
        ["Mã bộ phận", "Tên hiển thị", "Phân hệ", "Khe & GroupBlock", "Loài nguồn", "Bậc mở", "Chỉ số cộng thêm", "Kỹ năng & Hiệu ứng mở sau khi Sinh Sản"],
        [
            ("scorpion_head", "Đầu Nọc Bọ Cạp", "Sinh học", "Head: Đầu Nanh Độc", "venom_stalker", 1, "+8 HP, +3 ATK, +0.2 Tốc", "Phun Độc (venom_spit) • Đánh thường: Vuốt Nhiễm Độc"),
            ("beetle_horn", "Sừng Đá Thiết Giáp", "Sinh học", "Head: Đầu Sừng Thiết Giáp", "horn_predator", 1, "+18 HP, +4 ATK", "Quăng Đá (armor_throw), Húc Sừng Hất Tung (horn_gore) • Đánh thường: Húc Sừng Chấn Động"),
            ("magma_frog_head", "Đầu Ếch Dung Nham", "Phi sinh vật (Lửa)", "Head: Đầu Ếch Dung Nham", "magma_frog", 2, "+24 HP, +6 ATK, +0.1 Tốc", "Phun Hỏa Ngục (fire_breath), Cầu Dung Nham (magma_glob) • Đánh thường: Hàm Lửa Nhiệt Nham"),
            ("frost_golem_head", "Đầu Golem Băng Tinh", "Phi sinh vật (Băng)", "Head: Đầu Golem Băng Tinh", "frost_golem", 3, "+32 HP, +5 ATK", "Mảnh Băng Xuyên Thấu (frost_shards), Tia Hàn Băng (glacial_beam) • Đánh thường: Nanh Băng Vĩnh Cửu"),
            ("grazer_glands", "Tuyến Mầm Hồi Phục", "Sinh học", "Body: Thân Mầm Quang Hợp", "herb_grazer", 1, "+22 HP, +1 ATK, +0.35 Tốc", "Tái Sinh Tế Bào (hybrid_recover), Lao Tốc Hành (hybrid_sprint)"),
            ("beetle_shell", "Mai Giáp Gai Cứng", "Sinh học", "Body: Thân Giáp Gai", "armored_beetle", 1, "+42 HP, +3 ATK, -0.15 Tốc", "Húc Xuyên Phá (armor_dash), Giậm Chân (armor_stomp), Gầm Đẩy Lùi (hybrid_roar)"),
            ("scorpion_body", "Thân Tuyến Độc Quang", "Sinh học", "Body: Thân Độc Quang", "venom_stalker", 1, "+20 HP, +4 ATK, +0.25 Tốc", "Quét Đuôi Độc (venom_sweep), Bẫy Bào Tử (venom_trap), Bào Tử Bùng Nổ (hybrid_spore_pulse)"),
            ("magma_core_body", "Thân Lõi Nham Thạch", "Phi sinh vật (Lửa)", "Body: Thân Lõi Dung Nham", "magma_frog", 2, "+48 HP, +6 ATK, +0.1 Tốc", "Nhảy Dung Nham (lava_leap), Bùng Nổ Hỏa Tâm (flame_nova)"),
            ("frost_core_body", "Giáp Khối Băng Tinh", "Phi sinh vật (Băng)", "Body: Thân Golem Băng Tinh", "frost_golem", 3, "+62 HP, +4 ATK, -0.1 Tốc", "Khiên Băng Phản Chấn (ice_aegis), Đập Băng Địa Chấn (glacier_slam)"),
            ("sky_wings", "Cánh Chuồn Quang Học", "Sinh học", "Wings: Cánh Chuồn Quang Học", "skywing_hunter", 1, "+8 HP, +2 ATK, +0.55 Tốc", "Bay Lượn (hybrid_flight), Lao Cánh Xé Gió (hybrid_dive)"),
            ("bat_wings", "Cánh Màng Dơi Cổ", "Sinh học", "Wings: Cánh Dơi Đột Biến", "crystal_mite", 1, "+14 HP, +3 ATK, +0.40 Tốc", "Bay Lượn (hybrid_flight), Sóng Âm Chấn Nhiếp (sonic_screech)"),
            ("storm_wings", "Cánh Từ Trường Lôi Quang", "Phi sinh vật (Sét)", "Wings: Cánh Lôi Quang", "storm_construct", 4, "+26 HP, +7 ATK, +0.75 Tốc", "Bay Lượn (hybrid_flight), Biến Ảnh Tia Chớp (storm_blink), Mưa Thiên Lôi (thunder_tempest)"),
            ("scorpion_stinger_tail", "Đuôi Chích Nọc Độc", "Sinh học", "Tail: Đuôi Nọc Bọ Cạp", "venom_stalker", 1, "+12 HP, +4 ATK, +0.15 Tốc", "Quất Đuôi Độc (venom_lash), Loạt Kim Độc (venom_barrage)"),
            ("flame_sac_tail", "Túi Lửa Phun Trào", "Phi sinh vật (Lửa)", "Tail: Đuôi Lõi Nhiệt Nham", "magma_frog", 2, "+20 HP, +6 ATK, +0.15 Tốc", "Phun Hỏa Ngục (fire_breath), Mìn Nham Thạch (ember_mine)"),
            ("tesla_coil_tail", "Tụ Điện Lôi Quang", "Phi sinh vật (Sét)", "Tail: Đuôi Tụ Điện Lôi Quang", "storm_construct", 4, "+24 HP, +7 ATK, +0.35 Tốc", "Hồ Quang Điện Giật (chain_lightning), Xung Điện Quá Tải (overcharge_pulse)"),
        ],
        [22, 24, 20, 26, 18, 10, 24, 54],
    )

    # 4. Chi tiết Kỹ năng & Boss
    ws4 = wb.create_sheet("Chi tiết Kỹ năng & Boss")
    style_sheet(
        ws4,
        "Thông Số Kỹ Năng Chủ Động & Bộ Chiêu Boss Đa Giai Đoạn",
        ["Mã kỹ năng", "Tên kỹ năng", "Chủ sở hữu", "Hình dạng vùng đánh", "Sát thương (×ATK)", "Hồi chiêu (s)", "Thể lực", "Hiệu ứng đặc biệt"],
        [
            ("fire_breath", "Phun Hỏa Ngục", "Player / Ếch Lửa", "Hình nón 68° (8.5m)", 1.38, 5.5, 18, "Gây 2 tầng Thiêu Đốt + trải Thảm Dung Nham cháy dưới đất 4s."),
            ("magma_glob", "Cầu Dung Nham", "Player / Ếch Lửa", "Đạn parabol nổ 3.6m", 1.50, 7.0, 20, "Rơi nổ diện rộng, gây Thiêu Đốt và để lại Hồ Dung Nham."),
            ("lava_leap", "Nhảy Dung Nham", "Player / Boss Ếch Lửa", "Nhảy vọt 11.5m nổ 4.2m", 1.68, 8.5, 24, "Bay parabol tới điểm chỉ định, dậm nổ đẩy lùi + tạo Hồ Lửa."),
            ("flame_nova", "Bùng Nổ Hỏa Tâm", "Player", "Vòng tròn bán kính 6.2m", 1.55, 9.0, 24, "Phát nổ xung nhiệt đẩy văng kẻ địch và đốt 2 tầng Thiêu Đốt."),
            ("ember_mine", "Mìn Nham Thạch", "Player", "Bẫy nổ bán kính 3.0m", 1.65, 6.5, 16, "Tối đa 3 mìn lửa, kích nổ gây Thiêu Đốt và để lại vùng lửa."),
            ("frost_shards", "Mảnh Băng Xuyên Thấu", "Player / Cự Thạch Băng", "Chùm 5 đạn nón 38° (22m)", 0.88, 5.0, 16, "Mỗi mảnh gây 1 tầng Tê Cóng; trúng 3 mảnh Đóng Băng cứng 1.35s!"),
            ("glacial_beam", "Tia Hàn Băng", "Player", "Đạn xuyên lạnh 25m", 1.52, 6.5, 18, "Áp ngay 2 tầng Tê Cóng và làm chậm 35%."),
            ("ice_aegis", "Khiên Băng Phản Chấn", "Player / Boss Băng", "Lá chắn + Nổ 5.5m", 1.15, 11.0, 22, "Tạo Lá chắn hấp thụ 32% HP tối đa trong 6s + nổ lạnh xung quanh."),
            ("glacier_slam", "Đập Băng Địa Chấn", "Player / Boss Băng", "Vòng tròn 6.5m", 1.62, 9.5, 25, "Đóng băng choáng 1.2s + áp 2 tầng Tê Cóng."),
            ("storm_blink", "Biến Ảnh Tia Chớp", "Player / Tinh Linh Sét", "Lướt chớp 13.5m", 1.48, 6.0, 18, "Lướt siêu tốc xuyên mục tiêu + giật sét dây chuyền 3 kẻ địch."),
            ("thunder_tempest", "Mưa Thiên Lôi", "Player / Boss Bão Điện", "4 cột sét rơi liên hoàn", 1.18, 10.5, 28, "Gọi 4 luồng thiên lôi dội xuống vùng mục tiêu, gây Choáng + Điện Giật."),
            ("chain_lightning", "Hồ Quang Điện Giật", "Player", "Tia sét 24m nảy 4 mục tiêu", 1.35, 5.5, 17, "Bắn tia điện cao thế tự động phóng hồ quang sang 4 quái lân cận."),
            ("overcharge_pulse", "Xung Điện Quá Tải", "Player", "Cường hóa + Xung 5.2m", 1.05, 12.0, 20, "Hồi ngay 35 Thể lực, tăng +28% Tốc chạy trong 5s và giật sét xung quanh."),
            ("boss_meteor_shower", "Mưa Đá Hủy Diệt", "Boss Thiết Giáp / Băng", "4 thiên thạch rơi diện rộng", 1.35, 8.5, 0, "Chiêu hủy diệt tầm xa của Thủ Lĩnh khi người chơi đứng rỉa máu."),
            ("boss_leap_crush", "Cú Nhảy Nghiền Nát", "Boss Thú Sừng / Ếch Lửa", "Nhảy vọt 14m nổ 4.8m", 1.55, 7.5, 0, "Áp sát tức thời và làm Choáng 1.1s."),
            ("boss_venom_nova", "Mưa Độc Tử Thần", "Boss Độc / Bào Tử", "Chùm 7 tia độc 75° + Bẫy", 1.15, 6.5, 0, "Bắn quạt 7 luồng độc kèm để lại vùng độc ăn mòn."),
            ("boss_frost_fortress", "Pháo Đài Vĩnh Cửu", "Boss Cự Thạch Băng", "Khiên 28% HP + Nổ băng 6.8m", 1.30, 10.0, 0, "Vừa tạo giáp dày cho Boss vừa đóng băng mục tiêu áp sát."),
        ],
        [22, 24, 22, 26, 16, 14, 12, 56],
    )

    # 5. Đột biến Gen bị động (12 nhánh khớp chính xác js/evolution_genes.js)
    ws5 = wb.create_sheet("Đột biến Gen bị động")
    style_sheet(
        ws5,
        "12 Nhánh Đột Biến Gen Bị Động (Yêu cầu đã cấy bộ phận nguồn khi Sinh Sản)",
        ["Mã đột biến", "Tên nhánh gen", "Họ gen nguồn bắt buộc cấy trước", "Cấp tối đa", "Chi phí nâng", "Hiệu lực cộng dồn mỗi cấp (Cấp 1 / 2 / 3)"],
        [
            ("resist_toxin", "Kháng Độc & Nhiệt", "Mẫu Gen Độc Tố (gene_poison)", 3, "2 / 4 / 6 ĐG", "+12% / +24% / +36% Kháng sát thương Độc, Lửa đốt và Đầm Lầy"),
            ("hard_shell", "Vỏ Giáp Cứng", "Mẫu Gen Giáp Sừng (gene_carapace)", 3, "2 / 4 / 6 ĐG", "Giảm 11% / 22% / 33% sát thương trực tiếp nhận vào và +30 / +60 / +90 HP"),
            ("blood_drain", "Hấp Huyết Săn Mồi", "Mẫu Gen Nanh Sừng (gene_predator)", 3, "2 / 4 / 6 ĐG", "+10% / +20% / +30% Hút máu khi gây sát thương và +6 / +12 / +18 ATK gốc"),
            ("fast_metabolism", "Trao Đổi Chất", "Mẫu Gen Quang Sinh (gene_biolum)", 3, "2 / 4 / 6 ĐG", "+18% / +36% / +54% tốc độ hồi Thể lực và giảm 12%/cấp tốc độ đói"),
            ("potent_venom", "Độc Tố Đậm Đặc", "Mẫu Gen Độc Tố (gene_poison)", 3, "2 / 4 / 6 ĐG", "+35% / +70% / +105% sát thương Độc và +15%/cấp bán kính vùng độc"),
            ("venom_chain", "Độc Lan Truyền", "Mẫu Gen Độc Tố (gene_poison)", 3, "2 / 4 / 6 ĐG", "Khi độc nảy sát thương, lan sang 1 / 2 / 3 kẻ địch trong 6m"),
            ("thorn_hide", "Da Gai Phản Chấn", "Mẫu Gen Giáp Sừng (gene_carapace)", 3, "2 / 4 / 6 ĐG", "Phản lại 10% / 20% / 30% sát thương cận chiến nhận vào"),
            ("horn_crystal", "Xung Lực Sừng Thạch", "Mẫu Gen Nanh Sừng (gene_predator)", 3, "2 / 4 / 6 ĐG", "Kỹ năng Lướt / Nhảy +15%/cấp sát thương và +1.2m/cấp tầm xa"),
            ("cellular_regen", "Tái Tạo Tế Bào", "Mẫu Gen Quang Sinh (gene_biolum)", 3, "2 / 4 / 6 ĐG", "Tự hồi 1.6% / 3.2% / 4.8% HP tối đa mỗi giây khi an toàn 4s"),
            ("pyro_core", "Lõi Nhiệt Nham", "Tinh Hạch Dung Nham (gene_magma)", 3, "2 / 4 / 6 ĐG", "+32% / +64% / +96% sát thương Thiêu Đốt & Kỹ năng Lửa, +14%/cấp bán kính lửa"),
            ("cryo_ward", "Giáp Tinh Thể Băng", "Tinh Hạch Băng Vĩnh Cửu (gene_frost)", 3, "2 / 4 / 6 ĐG", "Tự kết tinh Lá Chắn 9% / 18% / 27% HP tối đa & +20%/cấp sát thương Băng"),
            ("storm_synapse", "Mạch Dẫn Lôi Quang", "Tinh Hạch Lôi Quang (gene_storm)", 3, "2 / 4 / 6 ĐG", "Giảm 8% / 16% / 24% hồi chiêu mọi kỹ năng và +6%/cấp tốc độ di chuyển"),
        ],
        [22, 26, 30, 12, 16, 58],
    )

    # 6. Loài & Phi Sinh Vật (10 loài)
    ws6 = wb.create_sheet("Loài & Phi Sinh Vật")
    style_sheet(
        ws6,
        "Hệ Sinh Thái 10 Loài Quái & Thực Thể Phi Sinh Vật Nguyên Tố",
        ["Mã loài", "Tên loài", "Phân loại", "Bậc Nguy Hiểm xuất hiện", "HP gốc", "ATK gốc", "Tốc độ", "Chiêu thức thường & Bộ chiêu Boss"],
        [
            ("herb_grazer", "Thảo Thú Mầm Xanh", "Sinh học (Ăn cỏ)", 1, 78, 8, 9.8, "Hiền lành, bỏ chạy khi máu thấp • Rơi Diệp Lục"),
            ("crystal_mite", "Bọ Tinh Thể Nhỏ", "Sinh học (Ăn tạp)", 1, 88, 11, 10.6, "Phản công khi bị đánh • Rơi Tinh Quang"),
            ("mire_spore", "Nấm Bào Tử Đầm Lầy", "Sinh học (Ăn tạp)", 1, 112, 14, 8.8, "Đặt Bẫy Bào Tử & Phun Độc • Boss: Mưa Độc Tử Thần + Vòng Bẫy"),
            ("skywing_hunter", "Chuồn Vũ Săn Mồi", "Sinh học (Ăn thịt)", 1, 118, 16, 12.6, "Bay lượn cơ động, Lao Cánh Xé Gió"),
            ("venom_stalker", "Bọ Cạp Độc Đầm Lầy", "Sinh học (Ăn thịt)", 1, 138, 18, 11.2, "Phun Độc + Quét Đuôi • Boss: Mưa Độc 7 Tia + Bẫy Độc + Quét Đuôi"),
            ("armored_beetle", "Bọ Thiết Giáp Gai", "Sinh học (Ăn thịt)", 1, 175, 19, 9.6, "Húc Xuyên + Giậm Chân • Boss: Mưa Đá Hủy Diệt + Húc + Giậm Chấn Động"),
            ("horn_predator", "Thú Sừng Đá Đầu Đàn", "Sinh học (Đỉnh chuỗi)", 1, 210, 23, 10.8, "Quăng Đá + Húc Sừng • Boss: Cú Nhảy Nghiền Nát + Mưa Đá + Địa Chấn"),
            ("magma_frog", "Ếch Lửa Dung Nham", "Phi sinh vật (Nguyên tố Lửa)", 2, 235, 26, 10.9, "Phun Hỏa Ngục hình nón trải thảm lửa + Cầu Dung Nham • Boss: Nhảy Dung Nham + Phun Lửa + Mưa Nham Thạch"),
            ("frost_golem", "Cự Thạch Băng Giá", "Phi sinh vật (Nguyên tố Băng)", 3, 310, 29, 9.2, "Bắn 5 Mảnh Băng gây Đóng Băng + Đập Băng • Boss: Pháo Đài Khiên Băng + Mảnh Băng + Địa Chấn Hàn Băng"),
            ("storm_construct", "Tinh Linh Bão Điện", "Phi sinh vật (Nguyên tố Sét)", 4, 275, 33, 13.0, "Biến Ảnh Tia Chớp + Hồ Quang Điện Giật • Boss: Mưa Thiên Lôi 4 cột + Biến Ảnh Sét + Quá Tải"),
        ],
        [20, 24, 26, 20, 10, 10, 10, 62],
    )

    # 7. Tổ, Scaling & Kiểm soát Spawn
    ws7 = wb.create_sheet("Tổ và vòng đời")
    style_sheet(
        ws7,
        "Kiểm Soát Mật Độ Spawn, Dây Xích Lãnh Thổ & Công Thức Scaling Quái Theo Người Chơi",
        ["Hạng mục", "Thông số chuẩn", "Giải thích cơ chế chống tràn quái & tự cân bằng độ khó"],
        [
            ("Trần quần thể toàn bản đồ", "Tối đa 24 cá thể (populationCap = 24)", "Không bao giờ vượt quá 24 sinh vật cùng lúc trên toàn thế giới."),
            ("Số quái lang thang mục tiêu", "9 cá thể (roamingTarget = 9)", "Chỉ duy trì 9 quái đi tuần tự do; phần còn lại là cư dân giữ tổ cố định."),
            ("Trần mỗi loài & chống tụ cụm", "Tối đa 3 con/loài • Tối đa 3 con trong 28m", "Ngăn một loài sinh sôi quá nhiều hoặc tụ thành bầy dày đặc tại một điểm."),
            ("Vùng an toàn Tổ Nhà", "Bán kính 24m quanh Tổ Nhà", "Quái lang thang thù địch không được phép spawn sát Tổ Nhà của người chơi."),
            ("Dây xích lãnh thổ Tổ (Leash)", "Tuần tra 12m • Đuổi tối đa 26m", "Boss và vệ binh tổ chỉ tuần tra quanh tổ 12m; nếu bị dụ quá 26m sẽ lập tức rút về tổ và hồi phục."),
            ("Tổ Nguyên Tố thức tỉnh động", "Tự mở khi đạt Tier 2 / Tier 3 / Tier 4", "Ngay khi người chơi mạnh lên đạt ngưỡng Bậc Nguy Hiểm mới, Tổ Nguyên Tố tương ứng sẽ trồi lên trên bản đồ kèm Boss nguyên tố."),
            ("Scaling HP Quái theo PowerScore", "×1.00 (Tier 1) -> ×3.20+ (Tier 6)", "Mỗi điểm PowerScore tăng +2.2% HP quái. Nhờ tính cả số lần Sinh Sản, Bộ Phận đã cấy và Đột Biến, quái vẫn mạnh ngay cả khi EP đời mới vừa về 0."),
            ("Scaling ATK & Tốc độ Quái", "ATK +1.7%/Power • Tốc độ +3%/Tier", "Đảm bảo sát thương của quái và Boss luôn gây áp lực thực sự khi người chơi mặc giáp dày."),
            ("Thủ Lĩnh Tổ (Boss)", "HP ×3.8 • ATK ×1.75 • Cuồng Nộ ở 55% HP", "Khi máu ≤ 55%, Boss phát sáng Cuồng Nộ: tăng thêm 28% ATK, 18% tốc độ và tung kỹ năng liên hoàn nhanh hơn 32%."),
        ],
        [30, 32, 86],
    )

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    wb.save(out_path)
    print("EXCEL_GENERATED_OK:", out_path, "SHEETS:", len(wb.sheetnames))


if __name__ == "__main__":
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_file = os.path.join(base_dir, "docs", "co_che_dong_lai_gen.xlsx")
    build_workbook(out_file)
