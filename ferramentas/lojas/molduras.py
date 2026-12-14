"""Capturas para as lojas: recebe capturas do telemóvel e faz as imagens da Google Play (1080x1920)
e da App Store (1320x2868, iPhone 6,9"), com uma frase por cima, no estilo da Feira Comercial.
Uso: python3 molduras.py captura1.png "Frase 1" captura2.png "Frase 2" ...  → pasta saida/"""
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
BOLD = '/usr/share/fonts/opentype/inter/Inter-Bold.otf'
FUNDO, OURO = (11, 11, 12), (243, 198, 78)

def cantos(im, r):
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, *im.size), r, fill=255)
    out = Image.new('RGBA', im.size); out.paste(im, (0, 0), m); return out

def moldura(cap, frase, W, H, nome):
    g = Image.new('RGB', (W, H), FUNDO)
    brilho = Image.new('L', (W, H), 0); ImageDraw.Draw(brilho).ellipse((-W*.2, H*.05, W*1.2, H*.75), fill=60)
    g = Image.composite(Image.new('RGB', (W, H), (52, 40, 14)), g, brilho.filter(ImageFilter.GaussianBlur(W*.25)))
    d = ImageDraw.Draw(g)
    tam = int(W * .072); f = ImageFont.truetype(BOLD, tam)
    # parte a frase em linhas que cabem
    linhas, atual = [], ''
    for p in frase.split():
        t = (atual + ' ' + p).strip()
        if d.textlength(t, font=f) > W * .84 and atual: linhas.append(atual); atual = p
        else: atual = t
    linhas.append(atual)
    y = int(H * .055)
    for l in linhas:
        d.text(((W - d.textlength(l, font=f)) / 2, y), l, font=f, fill=OURO); y += int(tam * 1.18)
    # telemóvel: a captura com cantos redondos e um aro escuro
    topo = y + int(H * .035); alt = H - topo - int(H * .04)
    c = cap.convert('RGB'); larg = int(c.width * alt / c.height)
    if larg > W * .86: larg = int(W * .86); alt = int(c.height * larg / c.width)
    c = c.resize((larg, alt), Image.LANCZOS)
    aro = int(W * .018); r = int(W * .07)
    x0 = (W - larg) // 2
    d.rounded_rectangle((x0 - aro, topo - aro, x0 + larg + aro, topo + alt + aro), r + aro, fill=(38, 38, 44))
    g.paste(cantos(c, r), (x0, topo), cantos(c, r))
    g.save(nome)

if __name__ == '__main__':
    a = sys.argv[1:]; os.makedirs('saida', exist_ok=True)
    for i in range(0, len(a), 2):
        cap = Image.open(a[i]); n = i // 2 + 1
        moldura(cap, a[i+1], 1080, 1920, f'saida/google-play-{n}.png')
        moldura(cap, a[i+1], 1320, 2868, f'saida/app-store-{n}.png')
    print('feito:', sorted(os.listdir('saida')))
