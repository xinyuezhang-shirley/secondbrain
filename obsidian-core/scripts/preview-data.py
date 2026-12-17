"""Refresh public preview assets explicitly. Does not read the vault or run on page load."""
import json, subprocess, datetime
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'design'
items=json.loads((root/'sources.json').read_text())
def get(url):
 return subprocess.check_output(['curl','--fail','--silent','--show-error','--location','--max-time','45',url])
keys=','.join('ISBN:'+b['isbn'] for b in items)
data=json.loads(get('https://openlibrary.org/api/books?bibkeys='+keys+'&format=json&jscmd=data'))
updates=[]
for old in items:
 b=data['ISBN:'+old['isbn']]
 cover=b['cover']['medium'];image=get(cover)
 if not image.startswith(b'\xff\xd8'):raise ValueError('Not a JPEG cover: '+old['isbn'])
 if not b.get('authors'):raise ValueError('Missing author: '+old['isbn'])
 updates.append((dict(old,title=b['title'],creator=', '.join(a['name'] for a in b['authors']),pages=b.get('number_of_pages'),source=b['url'],cover_source=cover,verified_at=datetime.date.today().isoformat()),image))
# Publish only after every item has been checked.
for b,image in updates:(root/b['cover']).write_bytes(image)
(root/'sources.json').write_text(json.dumps([b for b,_ in updates],indent=2)+'\n')
(root/'metadata-additional.json').write_text(json.dumps(data,indent=2)+'\n')
print('Updated ten verified local preview records and covers.')
