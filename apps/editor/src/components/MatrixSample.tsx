import {createContext,useContext} from 'react';
import {NodeViewWrapper,type NodeViewProps} from '@tiptap/react';
import {matrixAtPath,matrixHeaderStyle,matrixStyle} from '@pdf-templates/schema';

export const SampleContext = createContext<Record<string,any>>({});

export function MatrixSample({node,HTMLAttributes}:NodeViewProps) {
  const matrix = matrixAtPath(useContext(SampleContext),node.attrs.dataKey);
  const columns = Array.isArray(matrix?.columns) ? matrix.columns.filter((col:any)=>col && typeof col.key==='string') : [];
  const rows = Array.isArray(matrix?.rows) ? matrix.rows : [];
  return <NodeViewWrapper {...HTMLAttributes} contentEditable={false} className="matrix-block">
    Dynamic table · {node.attrs.dataKey}
    {columns.length>0 && <table>
      {node.attrs.withHeader && <thead><tr>{columns.map((col:any,i:number)=><th key={i}
        style={matrixHeaderStyle(node.attrs,matrix?.useDefaultHeaderStyle,col.headerTextStyle)}>
        {String(col.label ?? col.value ?? '')}</th>)}</tr></thead>}
      <tbody>{rows.slice(0,50).map((row:any,i:number)=><tr key={i}>{columns.map((col:any,j:number)=>{
        const cell=row?.[col.key];
        const src=cell?.src ?? cell;
        return <td key={j} style={matrixStyle(col.textStyle,cell?.textStyle)}>{col.type==='image'
          ? <>{typeof src==='string' && /^(https?:\/\/|data:image\/)/i.test(src) && <img src={src} alt="" width={row?.imageWidth ?? col.imageWidth ?? 80} height={row?.imageHeight ?? col.imageHeight}/>} {String(cell?.imageLabel ?? row?.imageLabel ?? col.imageLabel ?? '')}</>
          : String(cell?.value ?? cell ?? '')}</td>;
      })}</tr>)}</tbody>
    </table>}
    {rows.length>50 && <small>Showing 50 of {rows.length} rows</small>}
  </NodeViewWrapper>;
}
