import {App,TFile,normalizePath} from 'obsidian';
import type {VaultPort} from '../discovery/catalog';
export class ObsidianVault implements VaultPort{
 constructor(private app:App){}
 private path(value:string){if(value.split(/[\\/]/).some(x=>x==='..'||x.startsWith('.'))||/^(\/|[a-z]:)/i.test(value))throw Error('Unsafe vault path');return normalizePath(value);}
 private async parents(file:string){const parts=file.split('/').slice(0,-1);let current='';for(const p of parts){current=current?current+'/'+p:p;if(!await this.app.vault.adapter.exists(current))try{await this.app.vault.createFolder(current);}catch{if(!await this.app.vault.adapter.exists(current))throw Error('Could not create note folder');}}}
 async exists(p:string){return this.app.vault.adapter.exists(this.path(p));}
 async read(p:string){return this.app.vault.adapter.read(this.path(p));}
 async create(p:string,text:string){p=this.path(p);if(!/^(Library\/|Attachments\/Covers\/)/.test(p))throw Error('Unsupported write destination');await this.parents(p);await this.app.vault.create(p,text);}
 async writeBinary(p:string,bytes:Uint8Array){p=this.path(p);if(!p.startsWith('Attachments/Covers/'))throw Error('Unsupported cover destination');await this.parents(p);await this.app.vault.createBinary(p,Uint8Array.from(bytes).buffer);}
 async notes(){return this.app.vault.getMarkdownFiles().map(file=>({path:file.path,properties:this.app.metadataCache.getFileCache(file)?.frontmatter??{}}));}
 async setProperties(p:string,values:Record<string,unknown>){const f=this.app.vault.getAbstractFileByPath(this.path(p));if(!(f instanceof TFile))throw Error('Library note not found');await this.app.fileManager.processFrontMatter(f,front=>{for(const [key,value]of Object.entries(values))front[key]=value;});}
 async process(p:string,fn:(text:string)=>string){const f=this.app.vault.getAbstractFileByPath(this.path(p));if(!(f instanceof TFile)||!f.path.startsWith('Library/'))throw Error('Only Library notes can receive filed notes');await this.app.vault.process(f,fn);}
 /** Task Inbox capture: an explicit user action, the only write outside Personal System and Library. */
 async processInbox(fn:(text:string)=>string){const f=this.app.vault.getAbstractFileByPath('Tasks/Task Inbox.md');if(!(f instanceof TFile))throw Error('Tasks/Task Inbox.md was not found.');await this.app.vault.process(f,fn);}
 async open(p:string){const file=this.app.vault.getAbstractFileByPath(this.path(p));if(file instanceof TFile)await this.app.workspace.getLeaf(false).openFile(file);}
 resource(p:string){return this.app.vault.adapter.getResourcePath(this.path(p));}
}
