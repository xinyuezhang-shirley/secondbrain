from pathlib import Path
from PIL import Image

OUT=Path('outputs/mycoto-room-assets-wallless')
SRC=Path('/Users/shirleyzhang/.codex/generated_images/01a118c5-edad-73d3-958d-07d39e7d09f4/exec-3b58d1ca-734b-4f10-beed-01149dde1087.png')
W,H=360,180
M=['#3b4257','#c9cdd3','#b6bbc3','#8a8f99','#7b7f88','#7b7672','#55504d','#f4efed','#a9b6cb','#8c9cb6','#677489','#a7a695','#7e7d66','#e3c4c4','#c99ea3','#c98f96','#e6ecf2','#f4e3b5']
N=['#1c1f2e','#3a4160','#323853','#2a2f47','#24283d','#2f3348','#22263a','#c7cbe0','#6c78a0','#5a6690','#46507a','#4f5a6e','#3f4859','#7d7397','#665e80','#7d6a8f','#1f2440','#e9e6d6']
def rgb(s): return tuple(bytes.fromhex(s[1:]))
MP=list(map(rgb,M));NP=list(map(rgb,N))
art=Image.open(SRC).convert('RGBA')

def palette(im,night=False):
    pix=im.load(); target=NP if night else MP
    for y in range(H):
        for x in range(W):
            r,g,b,a=pix[x,y]
            if not a: continue
            idx=min(range(len(MP)),key=lambda i:(r-MP[i][0])**2+(g-MP[i][1])**2+(b-MP[i][2])**2)
            pix[x,y]=(*target[idx],a)
    return im

def make(name, crop, dest, night=False):
    # Crop a hand-pixeled object from the approved open-vignette direction,
    # resize into its documented native slot, then snap it to a 2x logical grid.
    x1,y1,x2,y2=crop; dx,dy,dw,dh=dest
    piece=art.crop((x1,y1,x2,y2)).resize((dw,dh),Image.Resampling.NEAREST)
    canvas=Image.new('RGBA',(W,H),(0,0,0,0));canvas.alpha_composite(piece,(dx,dy))
    canvas=canvas.resize((180,90),Image.Resampling.NEAREST).resize((W,H),Image.Resampling.NEAREST)
    palette(canvas,night).resize((1440,720),Image.Resampling.NEAREST).save(OUT/name)

# (source crop, requested native bounding box).  Supporting small-state assets
# remain from the handmade pack; these replacement layers set the visual language.
items={
 'window':((245,145,700,535),(20,22,68,70)),
 'bed':((205,535,705,805),(10,108,82,46)),
 'plant':((540,275,855,795),(88,90,30,64)),
 'clock':((700,155,815,360),(126,12,26,28)),
 'pendant':((805,175,920,460),(177,0,24,32)),
 'desk':((790,575,1235,805),(153,104,102,50)),
 'monitor':((920,435,1125,625),(174,74,44,34)),
 'desklamp':((1100,445,1265,655),(223,82,22,28)),
 'stool':((890,625,1010,810),(178,120,24,34)),
 'bookshelf':((1235,390,1495,810),(254,32,44,122)),
 'rug':((90,730,1570,855),(132,154,96,16)),
}
for label,(crop,dest) in items.items():
    if label=='desklamp':
        make('desklamp_off.png',crop,dest,True);make('desklamp_on.png',crop,dest,True)
    elif label=='monitor':
        make('monitor_off_morning.png',crop,dest);make('monitor_on_morning.png',crop,dest);make('monitor_off_night.png',crop,dest,True)
    else:
        make(f'{label}_morning.png',crop,dest)
        make(f'{label}_night.png',crop,dest,True)

def preview(name,night=False):
    im=Image.new('RGBA',(W,H),(0,0,0,0))
    base='room_base_night.png' if night else 'room_base_morning.png'
    im.alpha_composite(Image.open(OUT/base).convert('RGBA').resize((W,H),Image.Resampling.NEAREST))
    suffix='night' if night else 'morning'
    pieces=[f'sky_{suffix}.png',f'window_{suffix}.png',f'bed_{suffix}.png',f'plant_{suffix}.png',f'charms_{suffix}.png',f'clock_{suffix}.png','clock_hand_hour.png','clock_hand_minute.png',f'mailslot_{"empty_night" if night else "letter_morning"}.png',f'pendant_{suffix}.png',f'desk_{suffix}.png','monitor_off_night.png' if night else 'monitor_on_morning.png','desklamp_on.png' if night else 'notebook_morning.png',f'stool_{suffix}.png',f'bookshelf_{suffix}.png',f'door_closed_{suffix}.png',f'rug_{suffix}.png','light_moonlight_night.png' if night else 'light_sunbeam_morning.png']
    if night: pieces.append('light_lampglow_night.png')
    for f in pieces: im.alpha_composite(Image.open(OUT/f).convert('RGBA').resize((W,H),Image.Resampling.NEAREST))
    im.resize((1440,720),Image.Resampling.NEAREST).save(OUT/name)
preview('preview_morning.png');preview('preview_night.png',True)
print('Replaced core object layers with chunky wall-less artwork.')
