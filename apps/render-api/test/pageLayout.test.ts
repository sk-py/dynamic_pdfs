import { PDFDocument } from 'pdf-lib';
import { expect, it } from 'vitest';
import { textToDoc, type PageSettings } from '@pdf-templates/schema';
import { renderTemplateToPdf } from '../src/render';

async function documents(page: PageSettings) {
  const files = new Map<string, string>();
  await renderTemplateToPdf({
    body: textToDoc('Contents'), header: textToDoc('Company'), footer: textToDoc('Closing Page {page} of {total}'), page
  }, {}, {fetchImpl: async (_, init) => {
    for (const file of (init!.body as FormData).getAll('files') as File[]) files.set(file.name, await file.text());
    const pdf = await PDFDocument.create();
    pdf.addPage();
    return new Response(Buffer.from(await pdf.save()));
  }});
  return files;
}

it('reserves frame space around all sections and restores the sheet size on each PDF page', async () => {
  const bytes = await renderTemplateToPdf({body:textToDoc('Body'),header:textToDoc('Header'),footer:textToDoc('Footer'),
    page:{size:'Letter',pageFrame:{marginMm:5,paddingMm:4,widthPt:2}}},{},{fetchImpl:async (_,init) => {
    const form = init!.body as FormData;
    const width = Number(form.get('paperWidth'))*72;
    const height = Number(form.get('paperHeight'))*72;
    expect(width).toBeLessThan(612);
    const pdf = await PDFDocument.create();
    pdf.addPage([width,height]);
    pdf.addPage([width,height]);
    return new Response(Buffer.from(await pdf.save()));
  }});
  const pages = (await PDFDocument.load(bytes)).getPages();
  expect(pages).toHaveLength(2);
  for (const page of pages) {
    expect(page.getWidth()).toBeCloseTo(612);
    expect(page.getHeight()).toBeCloseTo(792);
    expect(page.getCropBox().x).toBeLessThan(-25);
  }
});

it('prints the header once, repeats the footer and independently numbers the header', async () => {
  const files = await documents({repeatHeader:false, numbering:'pageNo', numberPosition:'header', numberAlign:'right', watermark:'A & B'});
  expect(files.get('index.html')).not.toContain('Company');
  expect(files.get('header.html')).toContain('Company');
  expect(files.get('index.html')).toContain('A &amp; B');
  expect(files.get('header.html')).toContain('text-align:right">Page No <span class="pageNumber">');
  expect(files.get('footer.html')).toContain('Closing');
  expect(files.get('footer.html')).not.toContain('class="pageNumber"');
});

it('supports a final footer with page numbering disabled', async () => {
  const files = await documents({repeatFooter:false, numbering:'off'});
  expect(files.get('header.html')).toContain('Company');
  expect(files.get('index.html')).not.toContain('Closing');
  expect(files.get('index.html')).not.toContain('{page}');
  expect(files.get('footer.html')).toContain('Closing');
});

it.runIf(process.env.PDF_LAYOUT_CHECK)('renders a multi-page layout for page-by-page inspection', async () => {
  const { writeFile } = await import('node:fs/promises');
  const pdf = await renderTemplateToPdf({
    body: textToDoc(Array.from({ length: 160 }, (_, i) => 'Service line ' + i).join('\n')),
    header: textToDoc('COMPANY-HEADER'),
    footer: textToDoc('SERVICE-FOOTER'),
    page: { repeatHeader:false, repeatFooter:false, numbering:'total', numberAlign:'right', watermark:'DRAFT' }
  }, {});
  expect(Buffer.from(pdf).subarray(0,4).toString()).toBe('%PDF');
  await writeFile(process.env.PDF_LAYOUT_CHECK!,pdf);
}, 45000);

it('serializes zero heading spacing and retains spacing after dynamic table expansion', async () => {
  const { renderDocToHtml } = await import('../src/astCompiler');
  const html = renderDocToHtml({type:'doc',content:[
    {type:'heading',attrs:{level:1,gapAfter:0},content:[{type:'text',text:'Title'}]},
    {type:'paragraph'},
    {type:'dynamicMatrixTable',attrs:{dataKey:'items',gapBefore:24,gapAfter:16}}
  ]},{items:{columns:[{key:'name',label:'Name'}],rows:[{name:'A'}]}});
  expect(html).toMatch(/<h1[^>]*data-gap-after="0"/);
  expect(html).toMatch(/<table[^>]*data-gap-after="16"/);
  expect(html).toMatch(/<table[^>]*data-gap-before="24"/);
});

it('reserves header clearance and preserves empty lines in each print document', async () => {
  const section = {type:'doc',content:[{type:'paragraph'},{type:'paragraph',attrs:{gapAfter:24}}]};
  await renderTemplateToPdf({body:section,header:section,footer:section,page:{
    marginsMm:{top:25.4,left:10,right:10,bottom:10},headerGapMm:12.7
  }},{},{fetchImpl:async (_,init)=>{
    const form=init!.body as FormData;
    expect(Number(form.get('marginTop'))).toBeCloseTo(1.75);
    for (const file of form.getAll('files') as File[]) {
      const html=await file.text();
      expect(html).toContain('<p></p>');
      expect(html).toContain('p:empty::before');
    }
    return new Response('pdf');
  }});
});

it('prints horizontal line formatting and preserves plain legacy rules', async () => {
  const { renderDocToHtml } = await import('../src/astCompiler');
  const html = renderDocToHtml({type:'doc',content:[
    {type:'horizontalRule'}, {type:'horizontalRule',attrs:{length:55,thickness:3,ruleColor:'#334455',placement:'right'}}
  ]},{});
  expect(html).toContain('<hr>');
  expect(html).toMatch(/width:\s*55%/);
  expect(html).toMatch(/border-width:\s*3px 0px 0px/);
  expect(html).toMatch(/border-top-style:\s*solid/);
  expect(html).toMatch(/margin-left:\s*auto/);
  expect(html).toContain('#334455');
});

it('includes configured watermark appearance in the print document', async () => {
  const files = await documents({watermark:'DRAFT',watermarkStyle:{opacity:40,tilt:10,size:72,color:'#123456'}});
  const html = files.get('index.html');
  expect(html).toMatch(/opacity:\s*0.4/);
  expect(html).toContain('rotate(10deg)');
  expect(html).toMatch(/font-size:\s*72px/);
  expect(html).toContain('#123456');
});
