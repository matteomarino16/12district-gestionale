"""
Genera icone e loghi dell'app dai file originali in assets/brand/.

  python3 scripts/generate-icons.py      (richiede Pillow)

- logo-nero.png        → favicon, icona iPhone (apple-icon), icone PWA
- logo-trasparente.png → logo nell'interfaccia (barra laterale, accesso)
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
dark = Image.open(ROOT / "assets/brand/logo-nero.png").convert("RGB")
clear = Image.open(ROOT / "assets/brand/logo-trasparente.png").convert("RGBA")


def crop(img: Image.Image, size: int, cy: int = 530) -> Image.Image:
    """Ritaglio quadrato centrato sulla M (la pozza sotto la lettera sposta il centro in basso)."""
    half = size // 2
    return img.crop((512 - half, cy - half, 512 + half, cy + half))


def save(img: Image.Image, px: int, path: str) -> None:
    out = ROOT / path
    out.parent.mkdir(parents=True, exist_ok=True)
    img.resize((px, px), Image.LANCZOS).save(out, optimize=True)
    print(path, f"{px}x{px}")


# Icone grandi: la M riempie bene il quadrato.
save(crop(dark, 840), 512, "public/icons/icon-512.png")
save(crop(dark, 840), 192, "public/icons/icon-192.png")
save(crop(dark, 840), 180, "src/app/apple-icon.png")  # iPhone: quadrata e opaca, gli angoli li arrotonda iOS
# Maskable (Android): immagine intera, la M sta nella zona sicura dell'80%.
save(dark, 512, "public/icons/icon-maskable-512.png")
# Favicon: ritaglio stretto per restare leggibile a 32 px.
save(crop(dark, 760, 525), 64, "src/app/icon.png")

# Logo per l'interfaccia: margini trasparenti rimossi.
bbox = clear.getbbox()
mark = clear.crop(bbox)
w, h = mark.size
side = max(w, h)
square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
square.paste(mark, ((side - w) // 2, (side - h) // 2))
save(square, 256, "public/brand/logo-mark.png")
