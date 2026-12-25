import base64, io, pathlib
from PIL import Image
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent; out = root.parent / 'img'
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); g.goto((root / 'art.html').as_uri())
    def shot(js):
        d = g.evaluate(f"()=>{{{js};return document.getElementById('c').toDataURL('image/png')}}")
        return Image.open(io.BytesIO(base64.b64decode(d.split(',')[1]))).convert('RGB')
    shot("draw(1400,900,{seed:21,mx:.30,my:.27,mr:.075,pg:.70,calm:.4})").save(out / 'son-thuy.webp', quality=74, method=6)
    bia = shot("draw(700,600,{seed:5,mx:.5,my:.62,mr:.0,pg:0})")
    bia = shot("draw(700,600,{seed:12,mx:.74,my:.50,mr:.07,pg:.27})"); bia.save(out / 'bia.webp', quality=78, method=6)
    shot("draw(512,512,{seed:12,mx:.72,my:.26,mr:.09,pg:.30})").quantize(200).save(out / 'bia-512.png')
    for s in (512, 192, 180): shot(f"icon({s})").save(out / f'icon-{s}.png')
    b.close()
