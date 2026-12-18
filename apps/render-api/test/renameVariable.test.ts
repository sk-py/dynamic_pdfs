import {expect,it} from 'vitest';
import {planRename} from '../../editor/src/renameVariable';

const chip={section:'header',pos:1,key:'customer.name',attr:'key'} as const;
const copied={...chip,section:'body' as const};
const image={...chip,section:'footer' as const,attr:'src' as const};
const refs=[chip,copied,image];
const sample='{"customer":{"name":"Tatsuno"},"manual":0}';

it.each([true,false])('renames a nested or legacy table including its rows and columns (legacy=%s)',legacy=>{
  const table={rows:[{part:'Valve'}],columns:[{key:'part',label:'Part'}]};
  const source=JSON.stringify(legacy?{'abc.parts':table}:{abc:{parts:table}});
  const ref={...chip,key:'abc.parts',attr:'dataKey' as const};
  const refs=[ref,{...ref,section:'footer' as const}];
  const all=planRename(refs,ref,source,'order.parts',true);
  expect(all.changes).toHaveLength(2);
  expect(JSON.parse(all.text)).toEqual(legacy?{order:{parts:table}}:{abc:{},order:{parts:table}});
  const one=planRename(refs,ref,source,'order.parts',false);
  expect(one.changes).toHaveLength(1);
  expect(JSON.parse(one.text)).toEqual({...JSON.parse(source),order:{parts:table}});
  expect(()=>planRename(refs,ref,one.text,'order.parts',true)).toThrow(/already exists/);
});

it('splits a pasted chip without modifying the original key or unrelated sample data',()=>{
  const plan=planRename(refs,copied,sample,'customer.contact',false);
  expect(plan.changes).toEqual([{...copied,value:'customer.contact'}]);
  expect(JSON.parse(plan.text)).toEqual({customer:{name:'Tatsuno',contact:''},manual:0});
  const existing='{"customer":{"name":"A","contact":"B"}}';
  expect(planRename(refs,copied,existing,'customer.contact',false).text).toBe(existing);
});

it('moves the value and updates matching chips and image bindings across sections',()=>{
  const plan=planRename(refs,chip,sample,'client.name',true);
  expect(plan.changes.map(ref=>ref.value)).toEqual(['client.name','client.name','{{client.name}}']);
  expect(JSON.parse(plan.text)).toEqual({customer:{},client:{name:'Tatsuno'},manual:0});
  expect(()=>planRename(refs,chip,'{','newKey',true)).toThrow(/JSON/);
  expect(()=>planRename(refs,chip,sample,'manual',true)).toThrow(/already exists/);
});

it('renames explicit and implicit row fields only within the matching repeat array',()=>{
  const row={...chip,repeat:'items',key:'item.name'};
  const implicit={...copied,repeat:'items',key:'name'};
  const other={...copied,repeat:'parts',key:'item.name'};
  const data={name:'Root',parts:[{name:'A'}],items:[{name:'B'},{name:'C'}]};
  const plan=planRename([row,implicit,other],row,JSON.stringify(data),'item.label',true);
  expect(plan.changes.map(ref=>ref.value)).toEqual(['item.label','item.label']);
  expect(JSON.parse(plan.text)).toEqual({...data,items:[{label:'B'},{label:'C'}]});
});
