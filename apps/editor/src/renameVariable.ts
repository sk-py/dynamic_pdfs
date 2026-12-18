import type {Node as Doc} from '@tiptap/pm/model';
import {SAFE_KEY_REGEX} from '@pdf-templates/schema';

type Json = Record<string,unknown>;
const object = (v:unknown):v is Json => !!v && typeof v==='object' && !Array.isArray(v);
export type Section = 'body'|'header'|'footer';
type Ref = {section:Section;pos:number;key:string;attr:'key'|'src'|'dataKey';repeat?:string};

export function references(docs:Record<Section,Doc>):Ref[] {
  const result:Ref[]=[];
  for(const section of Object.keys(docs) as Section[]) {
    const doc=docs[section];
    doc.descendants((node,pos)=>{
      if(node.type.name==='dynamicMatrixTable'){
        result.push({section,pos,key:node.attrs.dataKey,attr:'dataKey'});
        return false;
      }
      const image=node.type.name==='image' && /^\{\{([^{}]+)\}\}$/.exec(node.attrs.src);
      const key=node.type.name==='variableChip'?node.attrs.key:image && image[1];
      if(!key)return;
      const location=doc.resolve(pos);
      let repeat:string|undefined;
      for(let d=location.depth;d>0;d--) {
        const parent=location.node(d);
        if(parent.type.name==='tableRow' && parent.attrs.repeatKey){repeat=parent.attrs.repeatKey;break}
      }
      result.push({section,pos,key,attr:image?'src':'key',repeat});
    });
  }
  return result;
}

function locate(ref:Ref,data:Json) {
  const rows=ref.repeat && Object.hasOwn(data,ref.repeat)?data[ref.repeat]:undefined;
  const explicit=ref.key.startsWith('item.');
  const first=ref.key.split('.')[0];
  const own=Array.isArray(rows)?rows.filter(row=>object(row) && Object.hasOwn(row,first)).length:0;
  if(ref.repeat && !explicit && own && Array.isArray(rows) && own!==rows.length && Object.hasOwn(data,first))
    throw Error('This variable reads both row and root values. Use an explicit item key before renaming.');
  const row=ref.repeat && (explicit || own>0);
  return {scope:row?ref.repeat:undefined,path:row && explicit?ref.key.slice(5):ref.key};
}

function write(obj:Json,key:string,value:unknown) {
  Object.defineProperty(obj,key,{value,enumerable:true,writable:true,configurable:true});
}
function parentOf(root:Json,parts:string[],create:boolean):Json|undefined {
  let obj=root;
  for(const key of parts.slice(0,-1)){
    if(!Object.hasOwn(obj,key)){
      if(!create)return;
      write(obj,key,{});
    }
    const next=obj[key];
    if(!object(next))throw Error('An existing value blocks the path through '+key+'.');
    obj=next;
  }
  return obj;
}

function tableField(root:Json,key:string) {
  const path=key.split('.');
  const last=path.pop()!;
  let parent=root;
  for(const segment of path){
    const value=Object.hasOwn(parent,segment) && parent[segment];
    if(!object(value))return Object.hasOwn(root,key)?{parent:root,last:key}:undefined;
    parent=value;
  }
  if(Object.hasOwn(parent,last))return {parent,last};
  return Object.hasOwn(root,key)?{parent:root,last:key}:undefined;
}

function renameTable(refs:Ref[],selected:Ref,root:Json,text:string,name:string,all:boolean) {
  const old=selected.key;
  if(name===old)throw Error('Enter a different table key.');
  if(name.startsWith(old+'.') || old.startsWith(name+'.'))throw Error('Choose a destination outside the original table path.');
  const dest=tableField(root,name);
  if(dest && all)throw Error('The destination field already exists: '+name);
  if(dest){
    const value=dest.parent[dest.last];
    if(!object(value) || !Array.isArray(value.columns) || !Array.isArray(value.rows))throw Error('The destination must contain a table with columns and rows.');
  }else{
    const src=tableField(root,old);
    const parts=name.split('.');
    const parent=parentOf(root,parts,true)!;
    write(parent,parts[parts.length-1],src?src.parent[src.last]:{rows:[],columns:[{key:'',value:''}]});
    if(all && src)delete src.parent[src.last];
  }
  const affected=all?refs.filter(ref=>ref.attr==='dataKey' && ref.key===old):[selected];
  return {changes:affected.map(ref=>({...ref,value:name})),text:dest?text:JSON.stringify(root,null,2)};
}

export function planRename(refs:Ref[],selected:Ref,text:string,name:string,all:boolean) {
  let data:unknown;
  try {data=JSON.parse(text)} catch {throw Error('Fix the sample JSON before renaming.')}
  if(!object(data))throw Error('Sample data must be a JSON object.');
  if(!SAFE_KEY_REGEX.test(name))throw Error('Enter a valid variable key.');
  const root=data;
  if(selected.attr==='dataKey')return renameTable(refs,selected,root,text,name,all);
  const old=locate(selected,root);
  const path=old.scope && name.startsWith('item.')?name.slice(5):name;
  if(path===old.path)throw Error('Enter a different variable key.');
  if(path.startsWith(old.path+'.') || old.path.startsWith(path+'.'))throw Error('Choose a destination outside the original field path.');
  const target=path.split('.'),source=old.path.split('.');
  const affected=all?refs.filter(ref=>{
    if(ref.attr==='dataKey')return false;
    if(ref.key!==selected.key && ref.key.replace(/^item\./,'')!==old.path)return false;
    const field=locate(ref,root);
    return field.scope===old.scope && field.path===old.path;
  }):[selected];
  const records=old.scope?root[old.scope]:[root];
  if(old.scope && records!==undefined && !Array.isArray(records))throw Error('The repeating table sample must be an array.');
  if(old.scope && records===undefined)write(root,old.scope,[]);
  let changed=!!old.scope && records===undefined;
  for(const record of (records ?? []) as unknown[]){
    if(!object(record))throw Error('Renaming row fields requires sample rows containing objects.');
    const dest=parentOf(record,target,true)!;
    const last=target[target.length-1];
    if(Object.hasOwn(dest,last)){
      if(all)throw Error('The destination field already exists: '+path);
      continue;
    }
    const src=all?parentOf(record,source,false):undefined;
    const original=source[source.length-1];
    const exists=src && Object.hasOwn(src,original);
    write(dest,last,exists?src[original]:'');
    if(exists)delete src[original];
    changed=true;
  }
  const changes=affected.map(ref=>{
    const key=old.scope?'item.'+path:name;
    const test=locate({...ref,key},root);
    if(test.scope!==old.scope || test.path!==path)throw Error('The new key would resolve to a different row field.');
    return {...ref,value:ref.attr==='src'?'{{'+key+'}}':key};
  });
  return {changes,text:changed?JSON.stringify(root,null,2):text};
}
