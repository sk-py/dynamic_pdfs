import {useState} from 'react';

export function TablePicker({insert,cancel,initialHeader}:{insert:(rows:number,cols:number,header:boolean)=>void;cancel:()=>void;initialHeader:boolean}) {
  const [size,setSize]=useState({rows:2,cols:3});
  const [header,setHeader]=useState(initialHeader);
  return <form className="layout-picker" onSubmit={e=>{e.preventDefault();insert(size.rows,size.cols,header)}}>
    <strong>{size.cols || 0} columns × {size.rows || 0} rows</strong>
    <div className="table-picker-grid">{Array.from({length:80},(_,i)=>{
      const rows=Math.floor(i/10)+1, cols=i%10+1;
      return <button key={i} type="button" tabIndex={-1} aria-label={cols+' columns, '+rows+' rows'}
        data-filled={rows<=size.rows && cols<=size.cols} onPointerEnter={()=>setSize({rows,cols})}
        onClick={()=>insert(rows,cols,header)}/>;
    })}</div>
    <div className="insert-field">{(['cols','rows'] as const).map(key=><label key={key}>{key==='cols'?'Columns':'Rows'}
      <input type="number" min="1" max={key==='cols'?50:500} required value={size[key] || ''}
        onChange={e=>setSize({...size,[key]:e.target.valueAsNumber || 0})}/></label>)}
      <label><input type="checkbox" checked={header} onChange={e=>setHeader(e.target.checked)}/>Header row</label>
      <button>Insert table</button><button type="button" onClick={cancel}>Cancel</button>
    </div>
  </form>;
}

export function RuleForm({attrs,apply,cancel}:{attrs:Record<string,any>;apply:(attrs:Record<string,any>)=>void;cancel:()=>void}) {
  return <form className="insert-field" onSubmit={e=>{
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    apply({length:Number(data.get('length')),thickness:Number(data.get('thickness')),ruleColor:data.get('ruleColor'),placement:data.get('placement')});
  }}>
    <label>Length (%)<input autoFocus name="length" type="number" min="1" max="100" required defaultValue={attrs.length ?? 100}/></label>
    <label>Thickness (px)<input name="thickness" type="number" min="1" max="16" required defaultValue={attrs.thickness ?? 1}/></label>
    <label>Placement<select name="placement" defaultValue={attrs.placement ?? 'center'}>
      <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
    </select></label>
    <label>Line colour<input name="ruleColor" type="color" defaultValue={attrs.ruleColor ?? '#333333'}/></label>
    <button>Apply line</button><button type="button" onClick={cancel}>Cancel</button>
  </form>;
}
