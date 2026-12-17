from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path('outputs/mycoto-room-assets')
OUT.mkdir(parents=True, exist_ok=True)
W,H,S=360,180,4
M={'o':'#3b4257','wall':'#c9cdd3','shade':'#b6bbc3','lower':'#b5bcc8','floor':'#8a8f99','fl':'#7b7f88','wood':'#7b7672','wd':'#55504d','bone':'#f4efed','s1':'#a9b6cb','s2':'#8c9cb6','s3':'#677489','olive':'#a7a695','olived':'#7e7d66','pink':'#e3c4c4','pinkd':'#c99ea3','heart':'#c98f96','sky':'#e6ecf2','light':'#f4e3b5'}
N={'o':'#1c1f2e','wall':'#3a4160','shade':'#323853','lower':'#343a57','floor':'#2a2f47','fl':'#24283d','wood':'#2f3348','wd':'#22263a','bone':'#c7cbe0','s1':'#6c78a0','s2':'#5a6690','s3':'#46507a','olive':'#4f5a6e','olived':'#3f4859','pink':'#7d7397','pinkd':'#665e80','heart':'#7d6a8f','sky':'#1f2440','light':'#f4e3b5'}

def layer(): return Image.new('RGBA',(W,H),(0,0,0,0))
def rect(d,xy,c): d.rectangle(xy,fill=c)
def outline_rect(d,xy,c,fill): d.rectangle(xy,fill=c); d.rectangle((xy[0]+1,xy[1]+1,xy[2]-1,xy[3]-1),fill=fill)
def save(im,n): im.resize((W*S,H*S),Image.Resampling.NEAREST).save(OUT/n)
def pix(d, pts,c):
    for x,y in pts: d.point((x,y),fill=c)
def line(d,xy,c,w=1): d.line(xy,fill=c,width=w)

def room_base(p,name):
    im=Image.new('RGBA',(W,H),p['wall']);d=ImageDraw.Draw(im)
    rect(d,(0,0,359,2),p['shade']); rect(d,(0,3,359,5),p['wall'])
    for x in range(8,360,18): line(d,(x,6,x,125),p['shade'])
    rect(d,(0,126,359,146),p['lower']); line(d,(0,147,359,147),p['o'])
    rect(d,(0,148,359,179),p['floor']); line(d,(0,159,359,159),p['fl']);line(d,(0,171,359,171),p['fl'])
    # maintain plain overlay zones in the background
    rect(d,(20,24,83,87),p['wall']);rect(d,(318,72,349,149),p['wall'])
    save(im,name)

def sky(p,name,night=False,rain=False):
    im=layer();d=ImageDraw.Draw(im)
    if rain:
        for x in range(28,76,6):
            for y in range(33+(x%3),79,9): line(d,(x,y,x-2,y+4),'#c6d0df')
    else:
        rect(d,(28,32,75,79),p['sky'])
        if night:
            # crescent and stars
            rect(d,(34,37,38,41),p['bone']);rect(d,(36,36,39,42),p['bone']);rect(d,(38,36,40,39),p['sky'])
            pix(d,[(50,38),(67,42),(59,50),(71,60),(44,58),(63,70)],p['bone'])
        else:
            rect(d,(28,72,75,79),p['light'])
            for x,y in [(35,43),(36,42),(37,43),(55,51),(56,50),(57,51)]: pix(d,[(x,y)],p['bone'])
    save(im,name)

def window(p,name):
    im=layer();d=ImageDraw.Draw(im);o=p['o']
    # Rod and frame; glass interior stays transparent.
    line(d,(18,23,85,23),o);line(d,(20,24,20,87),o,2);line(d,(83,24,83,87),o,2);line(d,(20,87,83,87),o,2)
    line(d,(27,31,76,31),p['wood'],2);line(d,(27,31,27,80),p['wood'],2);line(d,(76,31,76,80),p['wood'],2);line(d,(27,80,76,80),p['wood'],2)
    line(d,(51,32,51,79),p['wood']);line(d,(28,55,75,55),p['wood']);rect(d,(19,87,85,90),p['wd'])
    # tied curtains
    d.polygon([(21,26),(29,28),(28,58),(24,72),(21,70)],fill=p['pink']);d.polygon([(82,26),(74,28),(75,58),(79,72),(82,70)],fill=p['pink'])
    rect(d,(22,56,27,58),p['pinkd']);rect(d,(76,56,81,58),p['pinkd'])
    save(im,name)

def bed(p,name):
    im=layer();d=ImageDraw.Draw(im);o=p['o']
    rect(d,(12,120,18,148),p['wood']);rect(d,(13,113,19,121),p['wd']); outline_rect(d,(18,119,87,148),o,p['bone'])
    rect(d,(22,120,46,130),p['bone']);rect(d,(21,130,86,146),p['s1']);d.polygon([(50,120),(86,120),(86,145),(60,145),(48,136)],fill=p['s2'])
    rect(d,(22,146,85,149),p['wood']);rect(d,(21,149,25,152),p['wd']);rect(d,(80,149,84,152),p['wd']);save(im,name)

def plant(p,name):
    im=layer();d=ImageDraw.Draw(im);o=p['o'];rect(d,(96,142,108,151),p['wood']);rect(d,(98,151,106,152),p['wd']);line(d,(102,98,102,143),o);line(d,(102,112,95,106),o);line(d,(102,122,110,115),o)
    for x,y,flip in [(94,104,0),(107,113,1),(97,119,0),(105,128,1)]:
        d.polygon([(x,y),(x+(-5 if flip else 5),y-3),(x+(-6 if flip else 6),y+3)],fill=p['olive'])
    for x,y in [(94,124),(103,130),(108,121)]:
        d.polygon([(x,y),(x+5,y),(x+4,y+9),(x+2,y+12),(x,y+9)],fill=p['pink']);rect(d,(x+2,y+2,x+3,y+7),p['pinkd'])
    save(im,name)

def charms(p,name):
    im=layer();d=ImageDraw.Draw(im);o=p['o'];line(d,(104,27,104,31),o);d.polygon([(98,33),(101,30),(104,33),(107,30),(110,33),(104,41)],fill=p['heart']);rect(d,(100,34,108,36),p['bone']);line(d,(112,47,112,50),o)
    d.ellipse((103,50,110,56),fill=p['bone'],outline=o);d.ellipse((113,50,120,56),fill=p['bone'],outline=o);rect(d,(106,51,117,55),p['bone']);rect(d,(110,51,113,56),p['pinkd']);save(im,name)

def clock(p,name):
    im=layer();d=ImageDraw.Draw(im);d.ellipse((128,14,149,35),fill=p['o']);d.ellipse((130,16,147,33),fill=p['bone']);pix(d,[(139,17),(139,32),(131,25),(146,25)],p['o']);save(im,name)
def hand(name,l,c='#3b4257'):
    im=layer();d=ImageDraw.Draw(im);line(d,(139,25,139,25-l),c);save(im,name)

def mailslot(p,name,letter=False):
    im=layer();d=ImageDraw.Draw(im);o=p['o'];outline_rect(d,(124,64,145,81),o,p['wood']);rect(d,(127,70,142,72),p['wd'])
    if letter:
        rect(d,(128,60,140,69),p['bone']);line(d,(128,60,134,65),p['s2']);line(d,(140,60,134,65),p['s2']);rect(d,(137,60,139,62),'#d98f99' if p is N else '#a8545e')
    save(im,name)

def pendant(p,name):
    im=layer();d=ImageDraw.Draw(im);line(d,(189,0,189,15),p['o']);d.polygon([(182,16),(196,16),(199,25),(179,25)],fill=p['o']);d.polygon([(183,17),(195,17),(197,24),(181,24)],fill=p['s2']);save(im,name)

def desk(p,name):
    im=layer();d=ImageDraw.Draw(im);o=p['o'];outline_rect(d,(156,108,251,113),o,p['wood']);line(d,(161,113,161,151),p['wd'],2);line(d,(165,113,165,152),p['wood']);outline_rect(d,(220,113,251,150),o,p['wood'])
    for y in (125,137): line(d,(221,y,250,y),p['wd']);
    for y in (119,131,143): rect(d,(224,y,225,y),p['bone'])
    rect(d,(246,104,250,108),p['pink']);rect(d,(247,103,250,105),p['pink']);save(im,name)

def monitor(p,name,on=False):
    im=layer();d=ImageDraw.Draw(im);o=p['o'];outline_rect(d,(176,78,215,101),o,p['s3']);rect(d,(179,81,212,98),'#c6d0df' if on else p['s1'])
    if on:
        for y in (84,87,91,94):rect(d,(183,y,201+(y%3)*3,y),p['s2'])
    rect(d,(194,101,198,106),o);rect(d,(188,106,204,108),o);save(im,name)

def lamp(name,on):
    p=N;im=layer();d=ImageDraw.Draw(im);o=p['o'];rect(d,(230,106,240,108),o);line(d,(235,106,233,94),p['s2']);line(d,(233,94,229,90),p['s2']);d.polygon([(225,89),(232,89),(230,94),(223,94)],fill=p['o']);d.polygon([(226,90),(231,90),(229,93),(224,93)],fill=p['s2']);
    if on: rect(d,(226,94,228,95),p['light'])
    save(im,name)

def notebook(p,name):
    im=layer();d=ImageDraw.Draw(im);outline_rect(d,(160,102,173,107),p['o'],p['bone']);rect(d,(160,103,162,106),p['s2']);save(im,name)
def stool(p,name):
    im=layer();d=ImageDraw.Draw(im);d.ellipse((182,124,199,131),fill=p['o']);d.ellipse((184,125,197,130),fill=p['s2']);line(d,(186,131,185,151),p['wd'],2);line(d,(196,131,197,151),p['wd'],2);save(im,name)

def bookshelf(p,name):
    im=layer();d=ImageDraw.Draw(im);o=p['o'];outline_rect(d,(258,36,293,151),o,p['wood']);
    for y in (59,83,107,131):line(d,(260,y,291,y),p['wd'],2)
    # books
    for x,h,c in [(262,14,p['s2']),(266,17,p['bone']),(270,12,p['pink']),(275,15,p['olive'])]:rect(d,(x,58-h,x+2,58),c)
    d.ellipse((281,45,288,53),fill=p['bone']);rect(d,(282,51,287,56),p['bone']);pix(d,[(283,48),(286,48)],p['s3'])
    for base in (82,106):
        for x,h,c in [(262,15,p['bone']),(266,11,p['s2']),(270,17,p['pink']),(276,13,p['olive'])]:rect(d,(x,base-h,x+2,base),c)
    rect(d,(282,72,288,80),p['olive']);rect(d,(283,68,287,74),p['s1']);rect(d,(262,119,274,130),p['olive']);rect(d,(277,119,289,130),p['olive']);save(im,name)

def door(p,name,open_=False):
    im=layer();d=ImageDraw.Draw(im);o=p['o'];outline_rect(d,(318,72,349,150),o,p['wood']);
    if open_:
        rect(d,(320,74,347,148),p['o']);rect(d,(346,74,349,148),p['wood'])
    else:
        rect(d,(321,75,346,148),p['wood']);outline_rect(d,(324,81,343,108),p['o'],p['wood']);outline_rect(d,(324,114,343,141),p['o'],p['wood']);rect(d,(323,110,325,112),p['bone'])
    save(im,name)
def rug(p,name):
    im=layer();d=ImageDraw.Draw(im);d.polygon([(140,157),(216,157),(220,165),(144,165)],fill=p['o']);d.polygon([(142,158),(215,158),(218,164),(145,164)],fill=p['s2']);line(d,(155,160,207,160),p['bone']);line(d,(150,163,213,163),p['bone']);save(im,name)

def beam(p,name,alpha,kind='window'):
    im=layer();d=ImageDraw.Draw(im);c=tuple(ImageColor.getrgb(p['light']))+(alpha,) if False else p['light']
    # create with alpha specifically
    col=(*Image.new('RGB',(1,1),p['light']).getpixel((0,0)),alpha)
    if kind=='window': d.polygon([(62,80),(76,80),(148,150),(104,150)],fill=col)
    else:
        d.polygon([(226,95),(232,95),(246,108),(214,108)],fill=col);d.rectangle((218,78,243,98),fill=(*Image.new('RGB',(1,1),p['light']).getpixel((0,0)),max(15,alpha//3)))
    save(im,name)

# build primary assets
room_base(M,'room_base_morning.png');room_base(N,'room_base_night.png')
sky(M,'sky_morning.png');sky(N,'sky_night.png',True);sky(M,'sky_rain_overlay.png',rain=True)
for p,s in [(M,'morning'),(N,'night')]:
    window(p,f'window_{s}.png');bed(p,f'bed_{s}.png');plant(p,f'plant_{s}.png');charms(p,f'charms_{s}.png');clock(p,f'clock_{s}.png');mailslot(p,f'mailslot_empty_{s}.png');mailslot(p,f'mailslot_letter_{s}.png',True);pendant(p,f'pendant_{s}.png');desk(p,f'desk_{s}.png');notebook(p,f'notebook_{s}.png');stool(p,f'stool_{s}.png');bookshelf(p,f'bookshelf_{s}.png');door(p,f'door_closed_{s}.png');door(p,f'door_open_{s}.png',True);rug(p,f'rug_{s}.png')
monitor(M,'monitor_off_morning.png');monitor(M,'monitor_on_morning.png',True);monitor(N,'monitor_off_night.png')
hand('clock_hand_hour.png',5);hand('clock_hand_minute.png',8);lamp('desklamp_off.png',False);lamp('desklamp_on.png',True)
beam(M,'light_sunbeam_morning.png',64);beam(N,'light_moonlight_night.png',26);beam(N,'light_lampglow_night.png',76,'lamp')

def preview(p,name,night=False):
    base=Image.open(OUT/('room_base_night.png' if night else 'room_base_morning.png')).convert('RGBA').resize((W,H),Image.Resampling.NEAREST)
    items=['sky_'+('night' if night else 'morning')+'.png','window_'+('night' if night else 'morning')+'.png','bed_'+('night' if night else 'morning')+'.png','plant_'+('night' if night else 'morning')+'.png','charms_'+('night' if night else 'morning')+'.png','clock_'+('night' if night else 'morning')+'.png','clock_hand_hour.png','clock_hand_minute.png','mailslot_'+('empty_night' if night else 'letter_morning')+'.png','pendant_'+('night' if night else 'morning')+'.png','desk_'+('night' if night else 'morning')+'.png','monitor_off_night.png' if night else 'monitor_on_morning.png','desklamp_on.png' if night else 'notebook_morning.png','stool_'+('night' if night else 'morning')+'.png','bookshelf_'+('night' if night else 'morning')+'.png','door_closed_'+('night' if night else 'morning')+'.png','rug_'+('night' if night else 'morning')+'.png']
    if night: items += ['light_moonlight_night.png','light_lampglow_night.png']
    else: items += ['light_sunbeam_morning.png']
    for n in items:
        ov=Image.open(OUT/n).convert('RGBA').resize((W,H),Image.Resampling.NEAREST);base.alpha_composite(ov)
    save(base,name)
preview(M,'preview_morning.png');preview(N,'preview_night.png',True)
print(f'Wrote {len(list(OUT.glob("*.png")))} PNG files to {OUT}')
