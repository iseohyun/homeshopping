"""
잔디 그래프 분석 튜토리얼 저용량 동영상 생성기 (public/media/grass-tutorial.mp4)

시나리오:
  a. 패딩 클릭 -> Ctrl+클릭으로 목걸이 선택 -> Ctrl+클릭으로 팔찌 선택 (복수 선택)
  b. [+ 그래프 추가] 클릭 -> 사이드바 '브랜드 키워드 순' 펼치기 -> '베네통' 선택
  c. 상단 그래프 1 클릭 -> Ctrl+클릭으로 '패딩' 제거
"""

import hashlib
import math
import os
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFont

W, H = 860, 520
FPS = 15
TOTAL_SEC = 14.5
TOTAL_FRAMES = int(FPS * TOTAL_SEC)

FONT_REG_PATH = "C:/Windows/Fonts/malgun.ttf"
FONT_BOLD_PATH = "C:/Windows/Fonts/malgunbd.ttf"

F_TITLE = ImageFont.truetype(FONT_BOLD_PATH, 14)
F_HEAD = ImageFont.truetype(FONT_BOLD_PATH, 13)
F_BODY = ImageFont.truetype(FONT_REG_PATH, 13)
F_BODY_B = ImageFont.truetype(FONT_BOLD_PATH, 13)
F_SMALL = ImageFont.truetype(FONT_REG_PATH, 11)
F_SMALL_B = ImageFont.truetype(FONT_BOLD_PATH, 11)
F_TINY = ImageFont.truetype(FONT_REG_PATH, 10)
F_CAP = ImageFont.truetype(FONT_BOLD_PATH, 14)

# 라이트 Warm Paper 톤 (Common GUI 디자인 토큰과 조화)
C_BG = (236, 234, 228)
C_SURFACE = (250, 249, 246)
C_SUNKEN = (228, 225, 218)
C_BORDER = (210, 206, 198)
C_FG = (32, 31, 28)
C_MUTED = (115, 112, 104)
C_ACCENT = (34, 116, 74)
C_ACCENT_SOFT = (223, 240, 230)
C_ACTIVE_BG = (230, 238, 233)
C_CHIP_BG = (236, 242, 238)
C_CTRL_BG = (30, 41, 59)
C_CTRL_FG = (255, 255, 255)
C_CAP_BG = (28, 28, 30)

HEAT_COLORS = [
    (226, 224, 217),  # 0
    (168, 213, 186),  # 1
    (108, 182, 140),  # 2
    (56, 148, 99),    # 3
    (26, 108, 65),    # 4
]

PRODUCT_KEYWORDS = [
    ("패딩", 412),
    ("목걸이", 295),
    ("팔찌", 248),
    ("니트", 214),
    ("코트", 192),
    ("김치", 176),
]

BRAND_KEYWORDS = [
    ("베네통", 164),
    ("삼성", 142),
    ("LG", 128),
    ("정관장", 115),
]

# 레이아웃 좌표 상수
SIDEBAR_W = 210
HEADER_H = 44
CAPTION_H = 44

# 사이드바 항목 중심 좌표 계산용
PROD_HEAD_Y = HEADER_H + 1
PROD_ITEM_START_Y = PROD_HEAD_Y + 32
ITEM_H = 29

# 버튼 좌표
ADD_BTN_RECT = (W - 118, HEADER_H + 12, W - 18, HEADER_H + 38)
GRAPH1_RECT = (SIDEBAR_W + 16, HEADER_H + 48, W - 18, HEADER_H + 224)
GRAPH2_RECT = (SIDEBAR_W + 16, HEADER_H + 236, W - 18, HEADER_H + 412)


def ease_in_out(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def deterministic_heat(seed_words: list[str], col: int, row: int) -> int:
    if not seed_words:
        # 전체 상품: 비교적 고르게 분포
        h = hashlib.md5(f"all:{col}:{row}".encode()).digest()[0]
        if col < 22:
            return 0
        if h < 45:
            return 1
        if h < 120:
            return 2
        if h < 205:
            return 3
        return 4

    total = 0
    for kw in seed_words:
        h = hashlib.md5(f"{kw}:{col}:{row}".encode()).digest()[0]
        if col >= 22 and h > 165:
            total += 1 + (h % 3)
    if total == 0:
        return 0
    # 로그 스케일 시뮬레이션
    max_val = max(3, len(seed_words) * 3)
    ratio = math.log(total + 1) / math.log(max_val + 1)
    if ratio <= 0.28:
        return 1
    if ratio <= 0.52:
        return 2
    if ratio <= 0.76:
        return 3
    return 4


def count_for_keywords(words: list[str]) -> int:
    if not words:
        return 89987
    m = dict(PRODUCT_KEYWORDS + BRAND_KEYWORDS)
    return sum(m.get(w, 80) for w in words)


def prod_item_pos(idx: int) -> tuple[int, int]:
    return (105, PROD_ITEM_START_Y + idx * ITEM_H + ITEM_H // 2)


def brand_head_pos() -> tuple[int, int]:
    y = PROD_ITEM_START_Y + len(PRODUCT_KEYWORDS) * ITEM_H + 8
    return (105, y + 16)


def brand_item_pos(idx: int) -> tuple[int, int]:
    y = PROD_ITEM_START_Y + len(PRODUCT_KEYWORDS) * ITEM_H + 8 + 32
    return (105, y + idx * ITEM_H + ITEM_H // 2)


def get_scene_state(t: float):
    """시간 t(초)에 따른 UI 상태, 커서 위치, 클릭 파동, Ctrl 키 상태, 자막 반환"""
    # 타임라인 이벤트
    g1_kw: list[str] = []
    g2_exists = False
    g2_kw: list[str] = []
    active_graph = 1
    brand_open = False
    ctrl_pressed = False
    click_t = None  # 직전 클릭으로부터 경과 초

    # 상태 누적
    if t >= 1.5:
        g1_kw = ["패딩"]
    if t >= 3.0:
        g1_kw = ["패딩", "목걸이"]
    if t >= 4.6:
        g1_kw = ["패딩", "목걸이", "팔찌"]
    if t >= 6.4:
        g2_exists = True
        active_graph = 2
    if t >= 7.8:
        brand_open = True
    if t >= 9.2:
        g2_kw = ["베네통"]
    if t >= 10.9:
        active_graph = 1
    if t >= 12.6:
        g1_kw = ["목걸이", "팔찌"]

    # Ctrl 눌림 구간
    if (2.1 <= t <= 5.2) or (11.6 <= t <= 13.4):
        ctrl_pressed = True

    # 클릭 시점 목록
    click_times = [1.5, 3.0, 4.6, 6.4, 7.8, 9.2, 10.9, 12.6]
    for ct in click_times:
        if ct <= t <= ct + 0.45:
            click_t = t - ct
            break

    # 커서 웨이포인트 (시작시각, 도착시각, 시작좌표, 목표좌표)
    p_start = (430, 260)
    p_pad = prod_item_pos(0)
    p_neck = prod_item_pos(1)
    p_brac = prod_item_pos(2)
    p_add = ((ADD_BTN_RECT[0] + ADD_BTN_RECT[2]) // 2, (ADD_BTN_RECT[1] + ADD_BTN_RECT[3]) // 2)
    p_bhead = brand_head_pos()
    p_benet = brand_item_pos(0)
    p_g1 = (540, 145)

    segments = [
        (0.0, 0.7, p_start, p_start),
        (0.7, 1.4, p_start, p_pad),
        (1.4, 2.2, p_pad, p_pad),
        (2.2, 2.9, p_pad, p_neck),
        (2.9, 3.8, p_neck, p_neck),
        (3.8, 4.5, p_neck, p_brac),
        (4.5, 5.4, p_brac, p_brac),
        (5.4, 6.3, p_brac, p_add),
        (6.3, 7.0, p_add, p_add),
        (7.0, 7.7, p_add, p_bhead),
        (7.7, 8.4, p_bhead, p_bhead),
        (8.4, 9.1, p_bhead, p_benet),
        (9.1, 10.0, p_benet, p_benet),
        (10.0, 10.8, p_benet, p_g1),
        (10.8, 11.7, p_g1, p_g1),
        (11.7, 12.5, p_g1, p_pad),
        (12.5, TOTAL_SEC + 1, p_pad, p_pad),
    ]

    cx, cy = p_start
    for t0, t1, a, b in segments:
        if t0 <= t <= t1:
            frac = ease_in_out((t - t0) / max(0.001, t1 - t0))
            cx = lerp(a[0], b[0], frac)
            cy = lerp(a[1], b[1], frac)
            break

    # 단계별 자막
    if t < 2.1:
        caption = "1/3  사이드바에서 '패딩' 키워드를 클릭해 잔디 그래프에 적용합니다"
    elif t < 5.4:
        caption = "1/3  Ctrl 키를 누른 채 '목걸이', '팔찌'를 클릭해 복수 선택합니다"
    elif t < 7.0:
        caption = "2/3  [+ 그래프 추가] 버튼으로 비교용 잔디그래프를 추가합니다"
    elif t < 10.0:
        caption = "2/3  '브랜드 키워드 순'을 펼치고 '베네통'을 선택해 비교합니다"
    elif t < 11.6:
        caption = "3/3  상단 잔디그래프 1을 클릭해 편집 대상을 전환합니다"
    else:
        caption = "3/3  Ctrl 키를 누른 채 '패딩'을 다시 클릭해 선택에서 제거합니다"

    return {
        "g1_kw": g1_kw,
        "g2_exists": g2_exists,
        "g2_kw": g2_kw,
        "active_graph": active_graph,
        "brand_open": brand_open,
        "ctrl_pressed": ctrl_pressed,
        "cursor": (cx, cy),
        "click_t": click_t,
        "caption": caption,
    }


def draw_grass_card(draw: ImageDraw.ImageDraw, rect, keywords: list[str], is_selected: bool):
    x0, y0, x1, y1 = rect
    # 카드 배경 및 선택 테두리
    outline = C_ACCENT if is_selected else C_BORDER
    width = 2 if is_selected else 1
    if is_selected:
        draw.rounded_rectangle((x0 - 2, y0 - 2, x1 + 2, y1 + 2), radius=10, outline=C_ACCENT_SOFT, width=3)
    draw.rounded_rectangle(rect, radius=8, fill=C_SURFACE, outline=outline, width=width)

    # 1행 컴팩트 바: [총 건수] [#키워드...] ... [범례]
    bar_y = y0 + 10
    cnt = count_for_keywords(keywords)
    cnt_text = f"{cnt:,}건"
    bx = x0 + 12
    cw = draw.textlength(cnt_text, font=F_SMALL_B) + 14
    draw.rounded_rectangle((bx, bar_y, bx + cw, bar_y + 20), radius=10, fill=C_SUNKEN, outline=C_BORDER)
    draw.text((bx + 7, bar_y + 3), cnt_text, fill=C_FG, font=F_SMALL_B)
    bx += cw + 6

    if not keywords:
        draw.text((bx + 2, bar_y + 3), "전체 상품", fill=C_MUTED, font=F_SMALL)
    else:
        for kw in keywords:
            tag = f"#{kw} ×"
            tw = draw.textlength(tag, font=F_SMALL_B) + 14
            draw.rounded_rectangle((bx, bar_y, bx + tw, bar_y + 20), radius=10, fill=C_CHIP_BG, outline=C_ACCENT)
            draw.text((bx + 7, bar_y + 3), tag, fill=C_FG, font=F_SMALL_B)
            bx += tw + 5

    # 우측 범례
    lx = x1 - 122
    draw.text((lx, bar_y + 4), "적음", fill=C_MUTED, font=F_TINY)
    lx += 24
    for lv in range(5):
        draw.rounded_rectangle((lx, bar_y + 5, lx + 9, bar_y + 14), radius=2, fill=HEAT_COLORS[lv])
        lx += 12
    draw.text((lx + 2, bar_y + 4), "많음", fill=C_MUTED, font=F_TINY)

    # 월 라벨 + 52주 x 7일 잔디 그리드
    grid_x0 = x0 + 30
    grid_y0 = y0 + 48
    cell = 9
    gap = 2
    months = ["1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월"]
    for m_idx, m_lbl in enumerate(months):
        mx = grid_x0 + int(m_idx * (52 / 12) * (cell + gap))
        draw.text((mx, y0 + 35), m_lbl, fill=C_MUTED, font=F_TINY)

    dows = ["일", "월", "화", "수", "목", "금", "토"]
    for r, d_lbl in enumerate(dows):
        if r % 2 == 1:
            draw.text((x0 + 12, grid_y0 + r * (cell + gap) - 1), d_lbl, fill=C_MUTED, font=F_TINY)

    for col in range(52):
        for row in range(7):
            lv = deterministic_heat(keywords, col, row)
            cx = grid_x0 + col * (cell + gap)
            cy = grid_y0 + row * (cell + gap)
            draw.rounded_rectangle((cx, cy, cx + cell, cy + cell), radius=2, fill=HEAT_COLORS[lv])


def draw_cursor(draw: ImageDraw.ImageDraw, x: float, y: float, ctrl: bool, click_t):
    # 클릭 파동
    if click_t is not None:
        prog = click_t / 0.45
        r = 6 + prog * 22
        outline_col = C_ACCENT if prog < 0.7 else C_BORDER
        draw.ellipse((x - r, y - r, x + r, y + r), outline=outline_col, width=2)

    # 마우스 포인터 화살표
    pts = [
        (x, y),
        (x, y + 17),
        (x + 4.5, y + 13),
        (x + 8, y + 19),
        (x + 10.5, y + 17.5),
        (x + 7, y + 11.5),
        (x + 12.5, y + 11.5),
    ]
    draw.polygon(pts, fill=(255, 255, 255), outline=(20, 20, 20))

    # 커서 옆 Ctrl 배지
    if ctrl:
        bx, by = x + 16, y + 14
        draw.rounded_rectangle((bx, by, bx + 44, by + 20), radius=5, fill=C_CTRL_BG, outline=(96, 165, 250), width=1)
        draw.text((bx + 8, by + 3), "Ctrl", fill=C_CTRL_FG, font=F_SMALL_B)


def render_frame(t: float) -> Image.Image:
    st = get_scene_state(t)
    img = Image.new("RGB", (W, H), C_BG)
    draw = ImageDraw.Draw(img)

    # 1. 상단 헤더
    draw.rectangle((0, 0, W, HEADER_H), fill=C_SURFACE)
    draw.line((0, HEADER_H, W, HEADER_H), fill=C_BORDER, width=1)
    draw.text((16, 13), "키워드 분석", fill=C_FG, font=F_TITLE)

    # 헤더 중앙 탭: 수집데이터 | 잔디 그래프(활성)
    draw.text((SIDEBAR_W + 24, 14), "수집데이터", fill=C_MUTED, font=F_BODY)
    draw.text((SIDEBAR_W + 106, 14), "잔디 그래프", fill=C_FG, font=F_BODY_B)
    draw.line((SIDEBAR_W + 104, HEADER_H - 2, SIDEBAR_W + 174, HEADER_H - 2), fill=C_ACCENT, width=3)

    # 2. 좌측 사이드바 (설명 없는 꽉 찬 리스트)
    draw.rectangle((0, HEADER_H + 1, SIDEBAR_W, H - CAPTION_H), fill=C_SURFACE)
    draw.line((SIDEBAR_W, 0, SIDEBAR_W, H - CAPTION_H), fill=C_BORDER, width=1)

    active_kw_set = set(st["g1_kw"] if st["active_graph"] == 1 else st["g2_kw"])

    # 상품 키워드 순 헤더
    draw.rectangle((0, PROD_HEAD_Y, SIDEBAR_W - 1, PROD_HEAD_Y + 30), fill=C_SUNKEN)
    draw.text((12, PROD_HEAD_Y + 7), "▼ 상품 키워드 순", fill=C_FG, font=F_SMALL_B)
    draw.text((SIDEBAR_W - 36, PROD_HEAD_Y + 7), "612", fill=C_MUTED, font=F_TINY)

    for idx, (word, cnt) in enumerate(PRODUCT_KEYWORDS):
        iy = PROD_ITEM_START_Y + idx * ITEM_H
        is_sel = word in active_kw_set
        if is_sel:
            draw.rectangle((0, iy, SIDEBAR_W - 1, iy + ITEM_H), fill=C_ACTIVE_BG)
            draw.rectangle((0, iy, 3, iy + ITEM_H), fill=C_ACCENT)
        draw.text((14, iy + 7), f"{idx + 1}", fill=C_MUTED, font=F_TINY)
        draw.text((32, iy + 6), word, fill=C_FG, font=F_BODY_B if is_sel else F_BODY)
        cnt_s = str(cnt)
        cw = draw.textlength(cnt_s, font=F_TINY)
        draw.text((SIDEBAR_W - cw - 12, iy + 8), cnt_s, fill=C_MUTED, font=F_TINY)

    # 브랜드 키워드 순 헤더
    by = PROD_ITEM_START_Y + len(PRODUCT_KEYWORDS) * ITEM_H + 8
    draw.line((0, by - 1, SIDEBAR_W - 1, by - 1), fill=C_BORDER)
    draw.rectangle((0, by, SIDEBAR_W - 1, by + 30), fill=C_SUNKEN)
    arrow = "▼" if st["brand_open"] else "▶"
    draw.text((12, by + 7), f"{arrow} 브랜드 키워드 순", fill=C_FG, font=F_SMALL_B)
    draw.text((SIDEBAR_W - 36, by + 7), "148", fill=C_MUTED, font=F_TINY)

    if st["brand_open"]:
        for idx, (word, cnt) in enumerate(BRAND_KEYWORDS):
            iy = by + 32 + idx * ITEM_H
            is_sel = word in active_kw_set
            if is_sel:
                draw.rectangle((0, iy, SIDEBAR_W - 1, iy + ITEM_H), fill=C_ACTIVE_BG)
                draw.rectangle((0, iy, 3, iy + ITEM_H), fill=C_ACCENT)
            draw.text((14, iy + 7), f"{idx + 1}", fill=C_MUTED, font=F_TINY)
            draw.text((32, iy + 6), word, fill=C_FG, font=F_BODY_B if is_sel else F_BODY)
            cnt_s = str(cnt)
            cw = draw.textlength(cnt_s, font=F_TINY)
            draw.text((SIDEBAR_W - cw - 12, iy + 8), cnt_s, fill=C_MUTED, font=F_TINY)

    # 3. 우측 툴바: ◀ 2026 ▶  [전체 7개사] [CJ] [현대] ... [+ 그래프 추가]
    ty = HEADER_H + 12
    tx = SIDEBAR_W + 16
    # 연도 네비게이터
    draw.rounded_rectangle((tx, ty, tx + 24, ty + 26), radius=5, fill=C_SURFACE, outline=C_BORDER)
    draw.text((tx + 7, ty + 6), "◀", fill=C_FG, font=F_SMALL)
    tx += 26
    draw.rounded_rectangle((tx, ty, tx + 52, ty + 26), radius=5, fill=C_SURFACE, outline=C_BORDER)
    draw.text((tx + 10, ty + 5), "2026", fill=C_FG, font=F_SMALL_B)
    tx += 54
    draw.rounded_rectangle((tx, ty, tx + 24, ty + 26), radius=5, fill=C_SURFACE, outline=C_BORDER)
    draw.text((tx + 7, ty + 6), "▶", fill=C_FG, font=F_SMALL)
    tx += 32

    for lbl, active in [("전체 7개사", True), ("CJ온스타일", False), ("현대홈쇼핑", False), ("GS샵", False)]:
        bw = draw.textlength(lbl, font=F_SMALL_B if active else F_SMALL) + 18
        draw.rounded_rectangle(
            (tx, ty, tx + bw, ty + 26),
            radius=5,
            fill=C_FG if active else C_SURFACE,
            outline=C_FG if active else C_BORDER,
        )
        draw.text((tx + 9, ty + 5), lbl, fill=C_SURFACE if active else C_FG, font=F_SMALL_B if active else F_SMALL)
        tx += bw + 6

    # [+ 그래프 추가]
    draw.rounded_rectangle(ADD_BTN_RECT, radius=5, fill=C_ACCENT, outline=C_ACCENT)
    draw.text((ADD_BTN_RECT[0] + 12, ADD_BTN_RECT[1] + 5), "+ 그래프 추가", fill=(255, 255, 255), font=F_SMALL_B)

    # 4. 잔디그래프 카드 1 & 카드 2
    draw_grass_card(draw, GRAPH1_RECT, st["g1_kw"], st["active_graph"] == 1)
    if st["g2_exists"]:
        draw_grass_card(draw, GRAPH2_RECT, st["g2_kw"], st["active_graph"] == 2)

    # 5. 좌하단 Ctrl 키 상태 표시기 (누르고 있을 때 또렷하게)
    if st["ctrl_pressed"]:
        kx, ky = 14, H - CAPTION_H - 36
        draw.rounded_rectangle((kx, ky, kx + 112, ky + 26), radius=6, fill=C_CTRL_BG, outline=(96, 165, 250), width=2)
        draw.text((kx + 12, ky + 5), "Ctrl 누르는 중", fill=C_CTRL_FG, font=F_SMALL_B)

    # 6. 하단 자막 바
    draw.rectangle((0, H - CAPTION_H, W, H), fill=C_CAP_BG)
    draw.text((18, H - CAPTION_H + 12), st["caption"], fill=(248, 248, 245), font=F_CAP)

    # 진행 바
    prog_w = int((t / TOTAL_SEC) * W)
    draw.rectangle((0, H - 3, prog_w, H), fill=C_ACCENT)

    # 7. 마우스 커서
    draw_cursor(draw, st["cursor"][0], st["cursor"][1], st["ctrl_pressed"], st["click_t"])

    return img


def main():
    out_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "media"))
    os.makedirs(out_dir, exist_ok=True)
    out_mp4 = os.path.join(out_dir, "grass-tutorial.mp4")

    with tempfile.TemporaryDirectory() as tmpdir:
        for i in range(TOTAL_FRAMES):
            t = i / FPS
            frame = render_frame(t)
            frame.save(os.path.join(tmpdir, f"frame_{i:04d}.png"))

        cmd = [
            "ffmpeg",
            "-y",
            "-framerate", str(FPS),
            "-i", os.path.join(tmpdir, "frame_%04d.png"),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-crf", "28",
            "-preset", "slow",
            "-movflags", "+faststart",
            out_mp4,
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    size_kb = os.path.getsize(out_mp4) / 1024
    print(f"[Tutorial Video] 생성 완료: {out_mp4} ({size_kb:.1f} KB, {TOTAL_SEC}s @ {FPS}fps)")


if __name__ == "__main__":
    main()
