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
    {type:'dynamicMatrixTable',attrs:{dataKey:'items',gapAfter:16}}
  ]},{items:{columns:[{key:'name',label:'Name'}],rows:[{name:'A'}]}});
  expect(html).toMatch(/<h1[^>]*data-gap-after="0"/);
  expect(html).toMatch(/<table[^>]*data-gap-after="16"/);
});

it('includes configured watermark appearance in the print document', async () => {
  const files = await documents({watermark:'DRAFT',watermarkStyle:{opacity:40,tilt:10,size:72,color:'#123456'}});
  const html = files.get('index.html');
  expect(html).toMatch(/opacity:\s*0.4/);
  expect(html).toContain('rotate(10deg)');
  expect(html).toMatch(/font-size:\s*72px/);
  expect(html).toContain('#123456');
});
