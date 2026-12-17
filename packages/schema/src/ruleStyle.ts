import { Extension } from '@tiptap/core';

export const RuleStyle = Extension.create({
  name: 'ruleStyle',
  addGlobalAttributes() {
    return [{ types:['horizontalRule'], attributes:{
      length: {default:null, parseHTML:el=>Number(el.dataset.length)||null,
        renderHTML:a=>Number.isInteger(a.length) && a.length>=1 && a.length<=100
          ? {'data-length':a.length,style:`width:${a.length}%`} : {}},
      thickness: {default:null, parseHTML:el=>Number(el.dataset.thickness)||null,
        renderHTML:a=>Number.isInteger(a.thickness) && a.thickness>=1 && a.thickness<=16
          ? {'data-thickness':a.thickness,style:`border:0;border-top:${a.thickness}px solid`} : {}},
      ruleColor: {default:null, parseHTML:el=>el.dataset.ruleColor ?? null,
        renderHTML:a=>/^#[0-9a-f]{6}$/i.test(a.ruleColor)
          ? {'data-rule-color':a.ruleColor,style:`color:${a.ruleColor};border-top-color:${a.ruleColor}`} : {}},
      placement: {default:null, parseHTML:el=>el.dataset.placement ?? null,
        renderHTML:a=>['left','center','right'].includes(a.placement)
          ? {'data-placement':a.placement,style:`margin-left:${a.placement==='left'?'0':'auto'};margin-right:${a.placement==='right'?'0':'auto'}`} : {}},
    }}];
  },
});
