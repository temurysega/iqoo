"""Генерация иконки приложения и заставки Android из кода (собственная графика проекта).

Запуск из корня проекта:  python tools/make_icons.py
Рисуем в 4× и уменьшаем — так края получаются сглаженными.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

RES = os.path.join('android', 'app', 'src', 'main', 'res')
INK = (36, 52, 67, 255)
ENV = (114, 153, 139, 255)
GOLD = (213, 174, 100, 255)
GOLD_LIGHT = (235, 211, 160, 255)
BG = (244, 242, 234, 255)
SS = 4


def draw_mark(d: ImageDraw.ImageDraw, cx: float, cy: float, s: float) -> None:
    """Кристалл над краем ледяной планеты; s — масштаб (1.0 = холст 108)."""
    # свечение
    d.ellipse([cx - 24 * s, cy - 32 * s, cx + 24 * s, cy + 16 * s], fill=(213, 174, 100, 60))
    # планета
    r = 46 * s
    d.ellipse([cx - r, cy + 16 * s, cx + r, cy + 16 * s + 2 * r], fill=ENV)
    # кристалл
    top, mid, bot, hw = cy - 28 * s, cy - 6 * s, cy + 18 * s, 15 * s
    d.polygon([(cx, top), (cx + hw, mid), (cx, bot), (cx - hw, mid)], fill=GOLD)
    d.polygon([(cx, top), (cx + hw * 0.45, mid), (cx, bot), (cx - hw * 0.3, mid)], fill=GOLD_LIGHT)


def foreground(px: int) -> Image.Image:
    size = px * SS
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 108
    draw_mark(d, size / 2, size / 2, s * 0.9)
    return img.resize((px, px), Image.LANCZOS)


def legacy(px: int, round_shape: bool) -> Image.Image:
    size = px * SS
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    mask = Image.new('L', (size, size), 0)
    md = ImageDraw.Draw(mask)
    if round_shape:
        md.ellipse([0, 0, size - 1, size - 1], fill=255)
    else:
        md.rounded_rectangle([0, 0, size - 1, size - 1], radius=size * 0.22, fill=255)
    art = Image.new('RGBA', (size, size), INK)
    d = ImageDraw.Draw(art)
    draw_mark(d, size / 2, size / 2, size / 108 * 1.25)
    img.paste(art, (0, 0), mask)
    return img.resize((px, px), Image.LANCZOS)


def splash(w: int, h: int) -> Image.Image:
    img = Image.new('RGBA', (w, h), BG)
    icon = legacy(int(min(w, h) * 0.28), round_shape=False)
    x = (w - icon.width) // 2
    y = (h - icon.height) // 2 - int(min(w, h) * 0.06)
    img.alpha_composite(icon, (x, y))
    try:
        font = ImageFont.truetype(os.path.join(os.environ.get('WINDIR', 'C:\\Windows'), 'Fonts', 'segoeuib.ttf'), int(min(w, h) * 0.055))
        d = ImageDraw.Draw(img)
        text = 'Живой конспект'
        tw = d.textlength(text, font=font)
        d.text(((w - tw) / 2, y + icon.height + min(w, h) * 0.04), text, font=font, fill=INK)
    except OSError:
        pass
    return img.convert('RGB')


def maskable(px: int) -> Image.Image:
    # Полный квадрат без прозрачности: система сама обрежет его по своей форме.
    size = px * SS
    img = Image.new('RGBA', (size, size), INK)
    d = ImageDraw.Draw(img)
    draw_mark(d, size / 2, size / 2, size / 108 * 0.95)
    return img.resize((px, px), Image.LANCZOS)


def pwa_icons() -> None:
    folder = os.path.join('public', 'icons')
    os.makedirs(folder, exist_ok=True)
    legacy(192, False).save(os.path.join(folder, 'icon-192.png'))
    legacy(512, False).save(os.path.join(folder, 'icon-512.png'))
    maskable(512).save(os.path.join(folder, 'icon-maskable-512.png'))


def main() -> None:
    if not os.path.isdir(RES):
        sys.exit('Нет android/app/src/main/res: сначала выполните npx cap add android')
    dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
    for name, k in dens.items():
        folder = os.path.join(RES, f'mipmap-{name}')
        foreground(int(108 * k)).save(os.path.join(folder, 'ic_launcher_foreground.png'))
        legacy(int(48 * k), False).save(os.path.join(folder, 'ic_launcher.png'))
        legacy(int(48 * k), True).save(os.path.join(folder, 'ic_launcher_round.png'))
    for folder in os.listdir(RES):
        path = os.path.join(RES, folder, 'splash.png')
        if os.path.isfile(path):
            w, h = Image.open(path).size
            splash(w, h).save(path)
    with open(os.path.join(RES, 'values', 'ic_launcher_background.xml'), 'w', encoding='utf-8') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#243443</color>\n</resources>\n')
    # Иконка для веб-версии.
    legacy(64, False).save(os.path.join('public', 'favicon.png'))
    pwa_icons()
    print('icons ok')


if __name__ == '__main__':
    main()
