export function readRoute(search:string) {
  const params=new URLSearchParams(search);
  const templateId=params.get('templateId');
  if(templateId)return {screen:'template' as const,templateId};
  const screen=params.get('screen');
  return {screen:screen==='new' || screen==='admin'?screen:'library',templateId:null} as const;
}

export function navigate(screen:'template'|'new'|'admin'|'library',id?:string,replace=false) {
  const url=new URL(window.location.href);
  url.searchParams.delete('screen');
  url.searchParams.delete('templateId');
  if(screen==='template' && id)url.searchParams.set('templateId',id);
  else if(screen!=='library')url.searchParams.set('screen',screen);
  window.history[replace?'replaceState':'pushState'](null,'',url);
  window.dispatchEvent(new Event('popstate'));
}

export function subscribeRoute(update:()=>void) {
  window.addEventListener('popstate',update);
  return ()=>window.removeEventListener('popstate',update);
}
