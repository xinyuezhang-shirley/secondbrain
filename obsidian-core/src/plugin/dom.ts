export function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''):HTMLElementTagNameMap[K]{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;}
export function btn(label:string,level:'tape'|'label'|'text',action:(e:MouseEvent)=>unknown,extra=''){const b=el('button',`btn btn-${level} ${extra}`.trim(),label);b.type='button';b.addEventListener('click',e=>{e.stopPropagation();action(e);});return b;}
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const parse=(iso:string)=>/^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T12:00:00'):new Date(iso);
export function longDate(iso:string):string{const d=parse(iso);return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;}
export function shortDate(iso:string):string{const d=parse(iso);return `${d.getDate()} ${MONTHS[d.getMonth()]}`;}
