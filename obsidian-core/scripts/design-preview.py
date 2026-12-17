"""Generate the local data payload for study 03. HTML/CSS/JS are maintained directly.
Study 01's old generator is preserved as design-preview-v1.py.
"""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]/'design'
books=json.loads((root/'sources.json').read_text())
descriptions=[
'A collection of imagined cities, framed by conversations between Marco Polo and Kublai Khan. Short, distinct pieces make it possible to enter the book a city at a time.',
'Short fictions about labyrinths, invented books, memory and the nature of reality. Each story turns an idea into a world you can explore.',
'A novel of alienation told through the notebooks of a man who feels unable to belong. Its introspective voice connects with your reading interests, though its subject matter is emotionally heavy.',
'A fragmentary collection of observations, dreams and reflections on ordinary life. It lends itself to reading a few passages rather than following a continuous plot.',
'A guided creative practice built around exercises and regular reflection. A possible companion to returning to drawing or finding a more regular writing practice.',
'A memoir of a writing life alongside practical reflections on the craft. A different way into questions about drafting, revision and sustaining creative work.',
'A broad introduction to investing and the behavior of financial markets. It could sit alongside your financial-literacy journey, with questions carried into your own notes.',
'A wide-ranging account of scientific discovery, from the universe to life on Earth. A route into several of the general-knowledge subjects you want to explore.',
'Essays on images, art and the ways seeing is shaped by context. A compact connection between your curiosity about culture and your interest in visual storytelling.',
'An exploration of why everyday objects can be easy or frustrating to use. A bridge between observing the world and thinking about the software you make.'
]
for i,b in enumerate(books):
 assert 'error' not in b
 b['title']=b['title'][0].upper()+b['title'][1:]
 if i==0:b['title']='Invisible Cities'
 if i==7:b['title']='A Short History of Nearly Everything'
 b['description']=descriptions[i];b['catalog']=f'BK·{142+i:04d}';b['id']=b['isbn'];b['source']=b['source'].replace('http:','https:',1)
(root/'preview-data.js').write_text('/* Verified public sample records; no vault contents or credentials. */\nwindow.ARCHIVE_BOOKS = '+json.dumps(books,ensure_ascii=False,indent=2)+';\n')
print('Generated ten local sample records.')
