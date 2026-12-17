import { PDFDocument, rgb } from 'pdf-lib';
import { load } from 'cheerio';
import { DEFAULT_WATERMARK, type TemplateDef } from '@pdf-templates/schema';
import { renderDocToHtml } from './astCompiler';
import { embedPrintImages } from './printImages';
import { convertHtmlToPdf, type GotenbergOptions } from './gotenberg';
import { buildBodyDocument, buildHeaderFooterDocument, resolvePage } from './htmlDocument';

export async function renderTemplateToPdf(
  template: TemplateDef,
  data: Record<string, any>,
  opts?: GotenbergOptions & { preview?: boolean },
): Promise<Uint8Array> {
  const page = template.page ?? {};
  // Chromium resolves counters only in the repeating margin documents.
  const inlineCounters = (html: string) => html.replace(/(?:Page(?: No\.?)?\s*)?\{page\}(?:\s*(?:of|\/)\s*\{total\})?|\{total\}/gi, '');
  const section = (doc?: TemplateDef['header']) => {
    if (!doc) return '';
    const html = renderDocToHtml(doc, data);
    if (!page.numbering) return html;
    // Explicit numbering replaces legacy inline counters, including their usual labels.
    const $ = load(html, null, false);
    $('*').contents().each((_, node) => {
      if (node.type === 'text') node.data = inlineCounters(node.data);
    });
    return $.html();
  };
  const [headerHtml, footerHtml, bodyHtml] = await embedPrintImages([
    section(template.header), section(template.footer), renderDocToHtml(template.body, data)
  ], fetch, opts?.preview);
  let content = bodyHtml;
  if (page.watermark?.trim()) {
    const $ = load('<div class="watermark"></div>', null, false);
    const style = { ...DEFAULT_WATERMARK, ...page.watermarkStyle };
    $('.watermark').text(page.watermark).css({
      opacity: String(style.opacity / 100), color: style.color, 'font-size': style.size + 'px',
      transform: 'translate(-50%,-50%) rotate(' + style.tilt + 'deg)'
    });
    content += $.html();
  }
  let number = '';
  if (page.numbering && page.numbering !== 'off') {
    const formats = { number: '{page}', page: 'Page {page}', pageNo: 'Page No {page}', total: 'Page {page} of {total}' };
    number = '<div style="text-align:' + (page.numberAlign ?? 'center') + '">' + formats[page.numbering] + '</div>';
  }
  const body = buildBodyDocument(content, page.bodyBorder);
  const dimensions = resolvePage(page);
  // Chromium places margin documents outside body flow. Reserve the trailing
  // header block's spacing in the page margin as well (96 CSS pixels/inch).
  const headerGap = Number(template.header?.content?.at(-1)?.attrs?.gapAfter);
  if (headerHtml && headerGap > 0 && headerGap <= 100) dimensions.marginTop += headerGap / 96;
  if (headerHtml && page.headerGapMm) dimensions.marginTop += page.headerGapMm / 25.4;
  const frame = page.pageFrame;
  const insetPt = frame ? (frame.marginMm + frame.paddingMm) * 72 / 25.4 + frame.widthPt : 0;
  dimensions.paperWidth -= 2 * insetPt / 72;
  dimensions.paperHeight -= 2 * insetPt / 72;
  async function finish(bytes: Uint8Array) {
    if (!frame) return bytes;
    const pdf = await PDFDocument.load(bytes);
    for (const sheet of pdf.getPages()) {
      const {width,height} = sheet.getSize();
      const gap = frame.paddingMm * 72 / 25.4 + frame.widthPt / 2;
      sheet.setMediaBox(-insetPt,-insetPt,width+2*insetPt,height+2*insetPt);
      sheet.setCropBox(-insetPt,-insetPt,width+2*insetPt,height+2*insetPt);
      sheet.drawRectangle({x:-gap,y:-gap,width:width+2*gap,height:height+2*gap,borderWidth:frame.widthPt,borderColor:rgb(0,0,0)});
    }
    return pdf.save();
  }
  const print = (showHeader: boolean, showFooter: boolean, pageNumber?: number) => {
    const header = (showHeader ? headerHtml : '') + (page.numberPosition === 'header' ? number : '');
    const footer = (showFooter ? footerHtml : '') + (page.numberPosition !== 'header' ? number : '');
    return convertHtmlToPdf({
      body, pageNumber, page: dimensions,
      header: header || footer ? buildHeaderFooterDocument(header, page.marginsMm) : undefined,
      footer: header || footer ? buildHeaderFooterDocument(footer, page.marginsMm) : undefined
    }, opts);
  };
  const firstOnly = !!headerHtml && page.repeatHeader === false;
  const lastOnly = !!footerHtml && page.repeatFooter === false;
  const base = await print(!firstOnly, !lastOnly);
  if (!firstOnly && !lastOnly) return finish(base);

  // Reprint only the affected pages with the same body, margins and native counters.
  const document = await PDFDocument.load(base);
  const count = document.getPageCount();
  if (count === 1) return finish(await print(true, true));
  const edges = [firstOnly ? 1 : 0, lastOnly ? count : 0].filter(Boolean);
  for (const pageNumber of edges) {
    const bytes = await print(!firstOnly || pageNumber === 1, !lastOnly || pageNumber === count, pageNumber);
    const source = await PDFDocument.load(bytes);
    if (source.getPageCount() !== 1) throw new Error('Expected one page from the PDF renderer');
    const [replacement] = await document.copyPages(source, [0]);
    document.removePage(pageNumber - 1);
    document.insertPage(pageNumber - 1, replacement);
  }
  return finish(await document.save());
}
