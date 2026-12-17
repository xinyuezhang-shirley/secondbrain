"""Build a chunky, wall-less variant of the Mycoto room asset pack.

Objects retain their documented full-canvas positions.  Every source native
pixel layer is snapped to a 180x90 logical grid and expanded 8x, giving the
environment the same broad pixel cadence as the character sprites.
"""
from pathlib import Path
from PIL import Image, ImageDraw

SRC = Path('outputs/mycoto-room-assets')
OUT = Path('outputs/mycoto-room-assets-wallless')
OUT.mkdir(parents=True, exist_ok=True)
W,H=360,180
M={'o':'#3b4257','floor':'#8a8f99','fl':'#7b7f88','s1':'#a9b6cb','light':'#f4e3b5'}
N={'o':'#1c1f2e','floor':'#2a2f47','fl':'#24283d','s1':'#6c78a0','light':'#e9e6d6'}

def snap(im):
    """Preserve alpha while turning a 4x-native layer into 8x chunky pixels."""
    return im.convert('RGBA').resize((180,90),Image.Resampling.NEAREST).resize((1440,720),Image.Resampling.NEAREST)

def save_native(im,name):
    im.resize((1440,720),Image.Resampling.NEAREST).save(OUT/name)

def floor_base(p,name):
    im=Image.new('RGBA',(W,H),(0,0,0,0));d=ImageDraw.Draw(im)
    # A short freestanding grounding shadow, deliberately not a room boundary.
    d.polygon([(4,151),(352,151),(359,154),(0,154)], fill=p['floor'])
    d.rectangle((16,155,343,156),fill=p['fl'])
    for x in range(24,337,24):
        d.rectangle((x,157,x+7,157),fill=p['fl'])
    # restrained, stepped contact shadows where furniture rests
    for x1,x2 in [(10,90),(93,112),(154,254),(257,296),(316,351)]:
        d.rectangle((x1,151,x2,153),fill=p['o'])
    save_native(im,name)

def make_preview(p,name,night=False):
    im=Image.new('RGBA',(W,H),(0,0,0,0))
    base=Image.open(OUT/('room_base_night.png' if night else 'room_base_morning.png')).resize((W,H),Image.Resampling.NEAREST)
    im.alpha_composite(base)
    suffix='night' if night else 'morning'
    pieces=[
      f'sky_{suffix}.png',f'window_{suffix}.png',f'bed_{suffix}.png',
      f'plant_{suffix}.png',f'charms_{suffix}.png',f'clock_{suffix}.png',
      'clock_hand_hour.png','clock_hand_minute.png',
      f'mailslot_{"empty_night" if night else "letter_morning"}.png',
      f'pendant_{suffix}.png',f'desk_{suffix}.png',
      'monitor_off_night.png' if night else 'monitor_on_morning.png',
      'desklamp_on.png' if night else 'notebook_morning.png',
      f'stool_{suffix}.png',f'bookshelf_{suffix}.png',
      f'door_closed_{suffix}.png',f'rug_{suffix}.png',
      'light_moonlight_night.png' if night else 'light_sunbeam_morning.png'
    ]
    if night: pieces.append('light_lampglow_night.png')
    for piece in pieces:
        im.alpha_composite(Image.open(OUT/piece).convert('RGBA').resize((W,H),Image.Resampling.NEAREST))
    save_native(im,name)

# Produce each requested asset at a coarser logical resolution.
for path in SRC.glob('*.png'):
    if path.name.startswith('preview_') or path.name.startswith('room_base_'):
        continue
    snap(Image.open(path)).save(OUT/path.name)

floor_base(M,'room_base_morning.png')
floor_base(N,'room_base_night.png')
make_preview(M,'preview_morning.png')
make_preview(N,'preview_night.png',True)

print(f'Wrote {len(list(OUT.glob("*.png")))} wall-less layers.')
