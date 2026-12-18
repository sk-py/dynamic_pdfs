import { describe, expect, it } from 'vitest';
import { renderDocToHtml, resolveValue } from '../src/astCompiler';
import { TemplateError } from '../src/errors';

const T = (text: string, marks?: any[]) => ({ type: 'text', text, ...(marks ? { marks } : {}) });
const chip = (key: string, marks?: any[]) => ({ type: 'variableChip', attrs: { key }, ...(marks ? { marks } : {}) });
const P = (...content: any[]) => ({ type: 'paragraph', content });
const cell = (...content: any[]) => ({ type: 'tableCell', content });
const doc = (...content: any[]) => ({ type: 'doc', content }) as any;
const repeatTable = (key: string, ...cells: any[]) =>
  ({ type: 'table', content: [{ type: 'tableRow', attrs: { repeatKey: key }, content: cells }] });

describe('variables', () => {
  it('keeps editable cell styles local when substituting a variable in a repeated row', () => {
    const styled = { ...cell(P(chip('name'))), attrs: { style: 'font-style: italic; text-align: right;' } };
    const html = renderDocToHtml(doc(repeatTable('items', styled, cell(P(T('Unstyled'))))), {
      items: [{ name: 'First' }, { name: 'Second' }],
    });
    expect(html.match(/font-style: italic/g)).toHaveLength(2);
    expect(html.match(/<td><p>Unstyled<\/p><\/td>/g)).toHaveLength(2);
    expect(html).toContain('<p>Second</p>');
  });
  it('renders styled and linked variable text', () => {
    const html = renderDocToHtml(doc(P(chip('name', [
      {type:'textStyle',attrs:{fontFamily:'serif',fontSize:'18px',color:'#804010'}},
      {type:'highlight',attrs:{color:'#ffff00'}}, {type:'underline'},
      {type:'link',attrs:{href:'https://example.com'}}
    ]))), {name:'Acme'});
    for (const value of ['font-family: serif','font-size: 18px','color:', '<mark','<u>','href="https://example.com"','Acme']) expect(html).toContain(value);
  });
  it('substitutes values and keeps marks', () => {
    const html = renderDocToHtml(doc(P(chip('name', [{ type: 'bold' }]))), { name: 'Acme' });
    expect(html).toBe('<p><strong>Acme</strong></p>');
  });
  it('resolves dotted keys', () => {
    expect(renderDocToHtml(doc(P(chip('customer.name'))), { customer: { name: 'M' } })).toBe('<p>M</p>');
  });
  it('empty, null and missing values do not crash', () => {
    for (const data of [{ n: '' }, { n: null }, {}]) {
      expect(renderDocToHtml(doc(P(chip('n'), T(' x'))), data)).toBe('<p> x</p>');
    }
  });
  it('does not leak prototype properties', () => {
    expect(renderDocToHtml(doc(P(chip('constructor'))), {})).toBe('<p></p>');
    expect(resolveValue('toString', null, {})).toBe('');
  });
  it('rejects unsafe keys', () => {
    expect(() => renderDocToHtml(doc(P(chip('a}}{{{b'))), {})).toThrow(TemplateError);
  });
  it('treats "{{" typed in normal text as literal text (no template injection)', () => {
    const html = renderDocToHtml(doc(P(T('{{{secret}}} {{#each items}}'))), { secret: 'TOPSECRET' });
    expect(html).not.toContain('TOPSECRET');
    expect(html).toContain('{{{secret}}}');
  });
  it('escapes HTML inside values', () => {
    const html = renderDocToHtml(doc(P(chip('n'))), { n: '<img src=x onerror=alert(1)>' });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('repeat rows', () => {
  it('resolves document and per-row image URLs while keeping their selected widths', () => {
    const image = (key:string,width:number) => ({type:'image',attrs:{src:'{{'+key+'}}',width}});
    const html = renderDocToHtml(doc(image('company.logo',240),repeatTable('items',cell(image('item.photo',90)))),{
      company:{logo:'https://assets.example/logo.png'},items:[{photo:'https://assets.example/part.png'},{}]
    });
    expect(html.match(/<img /g)).toHaveLength(2);
    for (const value of ['https://assets.example/logo.png','https://assets.example/part.png','width="240"','width="90"']) expect(html).toContain(value);
  });
  it('clones one row per item', () => {
    const html = renderDocToHtml(doc(repeatTable('items', cell(P(chip('n'))))), { items: [{ n: 'x' }, { n: 'y' }] });
    expect(html).toContain('<td><p>x</p></td>');
    expect(html).toContain('<td><p>y</p></td>');
    expect(html).not.toContain('data-repeat-key');
  });
  it('drops a table that would have zero rows', () => {
    expect(renderDocToHtml(doc(repeatTable('items', cell(P(chip('n'))))), { items: [] })).toBe('<p></p>');
  });
  it('supports primitive arrays via {{this}}', () => {
    const html = renderDocToHtml(doc(repeatTable('items', cell(P(chip('this'))))), { items: ['a', 'b'] });
    expect(html).toContain('<p>a</p>');
    expect(html).toContain('<p>b</p>');
  });
  it('handles a nested table inside a repeated row', () => {
    const inner = { type: 'table', content: [{ type: 'tableRow', content: [cell(P(chip('n')))] }] };
    const html = renderDocToHtml(doc(repeatTable('items', cell(inner))), { items: [{ n: 'x' }, { n: 'y' }] });
    expect(html.match(/<table/g)).toHaveLength(3); // outer + 2 clones of inner
    expect(html).toContain('<p>x</p>');
    expect(html).toContain('<p>y</p>');
  });
  it('item fields shadow root fields; root fields still reachable', () => {
    const html = renderDocToHtml(doc(repeatTable('items', cell(P(chip('n'), T('|'), chip('currency'))))), {
      n: 'ROOT', currency: 'INR', items: [{ n: 'item' }],
    });
    expect(html).toContain('<p>item|INR</p>');
  });
  it('enforces the row cap', () => {
    const items = Array.from({ length: 5001 }, () => ({ n: 'x' }));
    expect(() => renderDocToHtml(doc(repeatTable('items', cell(P(chip('n'))))), { items })).toThrow(TemplateError);
  });
});

describe('matrix table', () => {
  const matrixDoc = (attrs: any = {}) => doc({ type: 'dynamicMatrixTable', attrs: { dataKey: 'm', ...attrs } });
  it('renders nested matrix paths and preserves old literal dotted keys',()=>{
    const template=matrixDoc({dataKey:'abc.tables.table'});
    const matrix=(value:string)=>({columns:[{key:'part'}],rows:[{part:value}]});
    const legacy={'abc.tables.table':matrix('Legacy row')};
    expect(renderDocToHtml(template,legacy)).toContain('Legacy row');
    const html=renderDocToHtml(template,{...legacy,abc:{tables:{table:matrix('Nested row')}}});
    expect(html).toContain('Nested row');
    expect(html).not.toContain('Legacy row');
  });
  const data = { m: { columns: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], rows: [{ a: 1, b: null }] } };

  it('inherits column formatting and overrides individual cell properties', () => {
    const html = renderDocToHtml(matrixDoc(), { m: {
      columns:[{key:'a',textStyle:{fontWeight:'bold',textAlign:'right',color:'#333'}}],
      rows:[{a:{value:0,textStyle:{color:'#abc',fontStyle:'italic',position:'fixed'}}}]
    }});
    expect(html).toContain('<p>0</p>');
    for (const css of ['font-weight: bold','text-align: right','color: #abc','font-style: italic']) expect(html).toContain(css);
    expect(html).not.toContain('position: fixed');
  });

  it('styles individual headings independently of data cells and honors the request override', () => {
    const payload = { ...data.m, columns: [
      { key: 'a', label: 'A', headerTextStyle: { fontStyle: 'italic', position: 'fixed' } },
      { key: 'b', label: 'B' },
    ] };
    const template = matrixDoc({ useDefaultHeaderStyle: false, headerBg: '#ccc' });
    const plain = renderDocToHtml(template, { m: payload });
    expect(plain.match(/background-color: transparent/g)).toHaveLength(2);
    expect(plain.match(/font-style: italic/g)).toHaveLength(1);
    expect(plain).toMatch(/<th[^>]*font-style: italic[^>]*><p>A<\/p>/);
    expect(plain).not.toContain('position: fixed');
    const styled = renderDocToHtml(template, { m: { ...payload, useDefaultHeaderStyle: true } });
    expect(styled.match(/background-color: #ccc/g)).toHaveLength(2);
    const hidden = renderDocToHtml(matrixDoc({ withHeader: false }), { m: { ...payload, useDefaultHeaderStyle: true } });
    expect(hidden).not.toContain('<th');
  });

  it('keeps borderless data rows when headings are disabled', () => {
    const template = matrixDoc({withHeader:false,borders:'hidden'});
    const html = renderDocToHtml(template,data);
    expect(html).toContain('data-borders="hidden"');
    expect(html).not.toContain('<th');
    expect(html).toContain('<p>1</p>');
    expect(renderDocToHtml(template,{m:{...data.m,rows:[]}})).toBe('<p></p>');
  });

  it('renders images only in image columns and leaves unsupported or missing sources blank', () => {
    const src = 'https://assets.example.com/part.png';
    const html = renderDocToHtml(matrixDoc(), {m: {
      columns: [{key:'photo',label:'Photo',type:'image'},{key:'name',label:'Part'}],
      rows: [{photo:src,name:src},{photo:'file:///image.png'},{}]
    }});
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain('src="' + src + '"');
    expect(html).toContain('<p>' + src + '</p>');
    expect(html).not.toContain('file:///');
  });
  it.each([[undefined, 80], [620, 620], [999, 680], [-5, 1], ['100%', 80]])(
    'sets the image column width %s to %s px', (imageWidth, expected) => {
      const html = renderDocToHtml(matrixDoc(), {m: {
        columns: [{key:'scan', label:'Scan', type:'image', imageWidth}],
        rows: [{scan:'https://assets.example.com/scan.jpg'}]
      }});
      expect(html).toContain('width="' + expected + '"');
    }
  );
  it('resolves each image setting independently for each row', () => {
    const photo = 'https://assets.example.com/test.jpg';
    const html = renderDocToHtml(matrixDoc(), {m:{
      columns:[{key:'photo',type:'image',imageWidth:140,imageHeight:50,imagePlacement:'center'}],
      rows:[{photo,imageHeight:90,imagePlacement:'right'}, {photo,imageWidth:70,imagePlacement:'invalid'}]
    }});
    const images = html.match(/<img\b[^>]*>/g) ?? [];
    expect(images).toHaveLength(2);
    for (const value of ['width="140"', 'height: 90px', 'data-align="right"']) expect(images[0]).toContain(value);
    for (const value of ['width="70"', 'height: 50px', 'data-align="center"']) expect(images[1]).toContain(value);
  });
  it.each(['top','bottom'].flatMap(side=>['left','center','right'].map(align=>({side,align}))))(
    'places a flat row caption at $side-$align independently of the image', ({side,align}) => {
      const html = renderDocToHtml(matrixDoc(), {m:{
        columns:[{key:'image',type:'image',imagePlacement:'center',imageLabelPlacement:'bottom-left'}],
        rows:[{image:'https://assets.example.com/image.jpg',imageLabel:'Keypad',imageLabelPlacement:side+'-'+align}]
      }});
      expect(html).toContain('text-align: '+align);
      expect(html).toContain('data-align="center"');
      expect(html.indexOf('Keypad') < html.indexOf('<img')).toBe(side === 'top');
    }
  );
  it('builds header + body from API columns and rows', () => {
    const src = 'https://assets.example.com/part.jpg';
    const labeled = renderDocToHtml(matrixDoc(), {m:{
      columns:[{key:'photo',type:'image',imageLabel:'Default'}],
      rows:[{photo:src},{photo:{src,imageLabel:'<Detail>'},imageLabelPlacement:'top'}, {photo:null,imageLabel:'Pending'}]
    }});
    expect(labeled).toMatch(/<img[^>]*><p>Default<\/p><\/td>/);
    expect(labeled).toMatch(/<p>&lt;Detail&gt;<\/p><img[^>]*><\/td>/);
    expect(labeled).toContain('<p>Pending</p></td>');
    expect(renderDocToHtml(matrixDoc({elementBorder:true,borders:'hidden'}),data)).toMatch(/<table[^>]*data-element-border/);
    const html = renderDocToHtml(matrixDoc({ headerBg: '#eee', fontSize: '9px' }), data);
    expect(html).toContain('<th style="background-color: #eee; font-size: 9px;"><p>A</p></th>');
    expect(html).toContain('<td style="font-size: 9px;"><p>1</p></td>');
    expect(html).toContain('<td style="font-size: 9px;"><p></p></td>');
  });
  it('falls back to safe style values (blocks CSS injection)', () => {
    const html = renderDocToHtml(matrixDoc({ headerBg: 'red;background:url(http://169.254.169.254)', fontSize: '99px' }), data);
    expect(html).not.toContain('169.254');
    expect(html).toContain('font-size: 12px;');
  });
  it('emits nothing when there are no columns', () => {
    expect(renderDocToHtml(matrixDoc(), {})).toBe('<p></p>');
  });
  it('rejects an unsafe dataKey', () => {
    expect(() => renderDocToHtml(matrixDoc({ dataKey: '__proto__;x' }), data)).toThrow(TemplateError);
  });
});

describe('document guards', () => {
  it('rejects non-doc bodies', () => {
    expect(() => renderDocToHtml({ type: 'paragraph' } as any, {})).toThrow(TemplateError);
  });
  it('rejects absurd nesting', () => {
    let node: any = P(T('x'));
    for (let i = 0; i < 60; i++) node = { type: 'blockquote', content: [node] };
    expect(() => renderDocToHtml(doc(node), {})).toThrow(TemplateError);
  });
});
