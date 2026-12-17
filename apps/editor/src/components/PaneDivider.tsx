import { useEffect, useState } from 'react';

export function PaneDivider({size,resize}:{size:number;resize:(size:number)=>void}) {
  const [stacked,setStacked]=useState(()=>window.matchMedia('(max-width:850px)').matches);
  useEffect(()=>{
    const media=window.matchMedia('(max-width:850px)');
    const change=()=>setStacked(media.matches);
    media.addEventListener('change',change);
    return ()=>media.removeEventListener('change',change);
  },[]);
  const clamp=(value:number)=>resize(Math.max(20,Math.min(80,value)));
  return <div className="pane-divider" role="separator" tabIndex={0}
    aria-label="Resize editor and PDF preview" aria-orientation={stacked?'horizontal':'vertical'}
    aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(size)}
    onPointerDown={e=>{
      if(e.button!==0)return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.parentElement!.classList.add('resizing');
    }}
    onPointerMove={e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const rect=e.currentTarget.parentElement!.getBoundingClientRect();
      clamp(100*(stacked?(e.clientY-rect.top)/rect.height:(e.clientX-rect.left)/rect.width));
    }}
    onLostPointerCapture={e=>e.currentTarget.parentElement?.classList.remove('resizing')}
    onDoubleClick={()=>resize(50)}
    onKeyDown={e=>{
      if(e.key===(stacked?'ArrowUp':'ArrowLeft'))clamp(size-5);
      else if(e.key===(stacked?'ArrowDown':'ArrowRight'))clamp(size+5);
      else if(e.key==='Home')clamp(20);
      else if(e.key==='End')clamp(80);
      else return;
      e.preventDefault();
    }}/>;
}
