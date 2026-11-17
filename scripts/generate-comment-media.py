"""Regenerate the original comment reaction pack (requires Pillow)."""
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'front-end/public/comment-media'
OUT.mkdir(parents=True, exist_ok=True)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
REACTIONS = [
    ('same-bro', 'SAME BRO', '#d4f76b', 'same relatable agree', 'smile'),
    ('why-me', 'WHY ME?', '#c4b5fd', 'sad crying pain', 'sad'),
    ('not-again', 'NOT AGAIN', '#ffab93', 'shock surprised chaos', 'shock'),
    ('you-got-this', 'YOU GOT THIS', '#a8e6d2', 'support love hugs', 'smile'),
    ('im-done', "I’M DONE", '#f4c2dd', 'tired done exhausted', 'flat'),
    ('big-mood', 'BIG MOOD', '#f7da78', 'mood relatable laugh', 'smile'),
]
GIFS = [
    ('barely-coping', 'BARELY COPING', '#c4b5fd', 'tired sad pain', 'flat'),
    ('plot-twist', 'PLOT TWIST', '#ffab93', 'shock surprised chaos', 'shock'),
    ('sending-hugs', 'SENDING HUGS', '#a8e6d2', 'support love hugs', 'smile'),
    ('same-energy', 'SAME ENERGY', '#d4f76b', 'same relatable agree', 'smile'),
]

def draw_card(label, color, mood, phase=0, animated=False):
    im = Image.new('RGB' if animated else 'RGBA', (320, 240), '#faf7ef' if animated else (0,0,0,0))
    d = ImageDraw.Draw(im)
    y = int(math.sin(phase) * 9)
    if animated:
        for x, yy in [(24,34),(284,65),(38,177),(278,190)]:
            r = 4 + int((math.sin(phase+x)+1)*2)
            d.ellipse((x-r,yy-r,x+r,yy+r), fill=color)
    d.ellipse((93,31+y,239,177+y), fill='#242424', outline='white', width=8)
    d.ellipse((81,19+y,227,165+y), fill=color, outline='#242424', width=4)
    # Limbs, eyes and expressions are deliberately simple, original artwork.
    d.line((88,105+y,65,91+y,54,102+y), fill='#242424', width=5)
    d.line((221,105+y,248,86-y,259,94-y), fill='#242424', width=5)
    for x in [125,180]:
        if mood == 'flat':
            d.line((x-7,76+y,x+7,76+y), fill='#242424', width=5)
        else:
            d.ellipse((x-5,66+y,x+5,83+y), fill='#242424')
    if mood == 'shock':
        d.ellipse((142,103+y,164,130+y), fill='#242424')
    elif mood == 'sad':
        d.arc((133,109+y,174,139+y), 190,350,fill='#242424',width=4)
        d.ellipse((187,86+y,196,104+y),fill='#55aee8')
    elif mood == 'flat':
        d.line((138,116+y,169,116+y),fill='#242424',width=4)
    else:
        d.arc((130,88+y,176,125+y),0,180,fill='#242424',width=4)
    d.rounded_rectangle((19,170,301,224),radius=14,fill='#242424',outline='white',width=4)
    font=ImageFont.truetype(FONT, 24 if len(label)<13 else 21)
    d.text((160,195),label,font=font,fill='white',anchor='mm')
    return im

catalog=[]
for kind, rows in [('sticker',REACTIONS),('gif',GIFS)]:
    for slug,label,color,tags,mood in rows:
        key=f'{kind}-{slug}'
        still=draw_card(label,color,mood,animated=kind=='gif')
        still.save(OUT/f'{key}.png')
        if kind=='gif':
            frames=[draw_card(label,color,mood,i*2*math.pi/16,True) for i in range(16)]
            frames[0].save(OUT/f'{key}.gif',save_all=True,append_images=frames[1:],duration=85,loop=0,optimize=True)
        catalog.append(dict(id=key,kind=kind,label=label.title(),tags=tags,
            url=f'/comment-media/{key}.{"gif" if kind=="gif" else "png"}',
            poster_url=f'/comment-media/{key}.png'))
for key, character, label, tags in [
    ('laughing','😂','Laughing','laugh funny joy tears'),
    ('crying-laughing','🤣','Rolling laughing','laugh funny tears'),
    ('sob','😭','Crying','sad tears hurt'),
    ('heart-eyes','😍','Love it','love heart crush'),
    ('heart-hands','🫶','Sending love','love support care'),
    ('skull','💀','I’m dead','funny laughing shocked'),
    ('facepalm','🤦','Facepalm','oops awkward mistake'),
    ('thinking','🤔','Thinking','hmm curious question'),
    ('clown','🤡','Clown behavior','oops chaotic silly'),
    ('sparkles','✨','Magic','sparkle celebrate happy'),
    ('broken-heart','💔','Ouch','sad heartbreak pain'),
    ('hug','🫂','Big hug','support care comfort'),
    ('fire','🔥','Fire','great amazing hot'),
    ('eyes','👀','I’m watching','watch curious drama'),
    ('party','🎉','Let’s go','celebrate happy win'),
    ('pleading','🥺','Please','pleading cute'),
]:
    catalog.append(dict(id=f'emoji-{key}',kind='emoji',label=label,tags=tags,
                        emoji=character,url='',poster_url=''))
(ROOT/'backend/app/comment_media_catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
print(f'Generated {len(catalog)} original reactions')
