from pathlib import Path
import json
import zipfile
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path('outputs/mycoto-approved-sprites-v3')
ROOT.mkdir(parents=True, exist_ok=True)
for sub in ('sprites', 'aligned-layers', 'reference'):
    (ROOT/sub).mkdir(exist_ok=True)
source = Image.open('outputs/room-review/assembled-room-chunkier-v2.png').convert('RGBA')
w,h = source.size
rgba = np.array(source)
# Every source pixel is owned by exactly one layer. Later regions take priority.
# The image is split without resampling, palette reduction, or new drawing.
regions = [
 ('ground_and_rug', [(0,0),(w,0),(w,h),(0,h)]),
 ('window', [(140,180),(503,180),(503,480),(140,480)]),
 ('heart_charm', [(666,148),(779,148),(779,319),(666,319)]),
 ('bone_charm', [(773,180),(881,180),(881,375),(773,375)]),
 ('clock', [(881,174),(1020,174),(1020,339),(881,339)]),
 ('pendant', [(1013,101),(1158,101),(1158,385),(1013,385)]),
 ('mail_slot_with_letter', [(808,366),(958,366),(958,482),(808,482)]),
 ('bed', [(38,468),(155,468),(155,523),(344,523),(344,543),(626,543),(660,585),(660,780),(38,780)]),
 ('plant', [(490,306),(731,306),(781,365),(790,438),(821,457),(817,507),(775,542),(744,599),(724,630),(724,740),(635,740),(622,649),(635,573),(575,544),(535,523),(484,499)]),
 ('desk', [(756,574),(1281,574),(1281,769),(756,769)]),
 ('monitor', [(950,449),(1097,449),(1097,576),(950,576)]),
 ('notebook', [(805,535),(941,535),(941,583),(805,583)]),
 ('desk_lamp', [(1105,405),(1262,405),(1262,570),(1151,570),(1151,515),(1105,510)]),
 ('mug', [(1098,515),(1171,515),(1171,575),(1098,575)]),
 ('stool', [(848,620),(1015,620),(1055,649),(1055,715),(1035,715),(1035,782),(1000,782),(1000,703),(958,703),(958,785),(923,785),(923,708),(892,708),(892,761),(857,761),(857,698),(848,698)]),
 ('bookshelf', [(1262,258),(1517,258),(1517,774),(1262,774)]),
 ('door_closed', [(1522,327),(1736,327),(1736,756),(1522,756)]),
]
owners=np.zeros((h,w),dtype=np.uint8)
for i,(name,points) in enumerate(regions):
    mask=Image.new('1',(w,h)); ImageDraw.Draw(mask).polygon(points,fill=1)
    owners[np.array(mask,dtype=bool)] = i
entries=[]
rebuilt=Image.new('RGBA',(w,h))
for i,(name,_) in enumerate(regions):
    arr=rgba.copy()
    arr[owners!=i]=0
    im=Image.fromarray(arr)
    box=im.getbbox()
    if box is None: continue
    im.save(ROOT/'aligned-layers'/f'{name}.png')
    im.crop(box).save(ROOT/'sprites'/f'{name}.png')
    rebuilt.alpha_composite(im)
    entries.append({'id':name,'file':f'sprites/{name}.png',
                    'aligned_file':f'aligned-layers/{name}.png',
                    'x':box[0],'y':box[1],'width':box[2]-box[0],'height':box[3]-box[1],
                    'z_index':i})
source.save(ROOT/'assembled-room.png')
rebuilt.save(ROOT/'reference/reassembled.png')
vis=rgba[:,:,3]>0
assert np.array_equal(np.array(rebuilt)[vis],rgba[vis]), 'Visible pixels changed'
assert np.array_equal(np.array(rebuilt)[:,:,3],rgba[:,:,3]), 'Alpha changed'
manifest={'canvas':{'width':w,'height':h},'pixel_art_resampled':False,
          'coordinate_origin':'top-left','sprites':entries,
          'notes':['Approved static scene; visible-pixel extraction only.',
                   'Hidden portions of overlapping objects are not reconstructed.',
                   'Clock hands, letter, bookcase contents, window sky, and lighting are baked into their objects.',
                   'This pack contains the approved scene, not additional night/open/off animation states.']}
(ROOT/'layout.json').write_text(json.dumps(manifest,indent=2)+'\n')
(ROOT/'README.md').write_text('''# Mycoto — approved room sprites

This pack preserves the approved room artwork at its original 1774 × 887 size.
No downsampling, pixel enlargement, palette replacement, or redrawing was applied.

## Files

- `assembled-room.png`: complete approved scene with transparency.
- `sprites/`: tightly cropped transparent object images.
- `layout.json`: original placement, dimensions, and stacking order for each crop.
- `aligned-layers/`: the same pieces on full-size canvases. Place every layer at (0, 0).
- `reference/reassembled.png`: reconstruction used for the pixel equality check.

To use cropped sprites, draw each at its `x`, `y` in `layout.json`. Apply one common
scale factor to the room and placements, and use nearest-neighbor display filtering.
The PNG dimensions reflect the approved source; they are not 1440 × 720 exports.

## Scope and limitations

These are the visible portions of objects from the approved static artwork.
Assembled together, they reproduce every visible pixel and its alpha exactly.
Pixels concealed behind another object do not exist in the source: moving pieces
apart can reveal gaps or cut edges. Some contact shadows remain with furniture.
The rug and remaining ground shadows share one layer.

Window sky and curtains, clock hands, envelope, monitor content, lamp light,
and shelf contents are baked into their corresponding objects. Mycoto is separate
and is not included. Additional night, open-door, empty-mail, clock-hand and
on/off states from the initial 47-file specification are not included here.
''')
archive=ROOT.parent/'mycoto-approved-sprites-v3.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
    for path in sorted(ROOT.rglob('*')):
        if path.is_file(): z.write(path,Path(ROOT.name)/path.relative_to(ROOT))
print(json.dumps({'objects':len(entries),'size':[w,h],'verified':'Exact visible RGBA reconstruction','zip':str(archive)}))
