import { readReceiptColumns } from './receipt-layout.js';
import { parseReceiptText, receiptLimit } from './receipt-data.js';

export function imageTransform(image, {angle=0,top=0,bottom=0,side=0,keystone=0,contrast=false}={}) {
  if(image.naturalWidth*image.naturalHeight>30_000_000) throw Error('IMAGE_PIXEL_LIMIT');
  const scale=Math.min(1,2450/Math.max(image.naturalWidth,image.naturalHeight),
    Math.sqrt(2_800_000/(image.naturalWidth*image.naturalHeight)));
  const width=Math.max(1,Math.round(image.naturalWidth*scale));
  const height=Math.max(1,Math.round(image.naturalHeight*scale));
  const rotated=document.createElement('canvas');
  [rotated.width,rotated.height]=angle%180?[height,width]:[width,height];
  const source=rotated.getContext('2d');
  source.translate(rotated.width/2,rotated.height/2);
  source.rotate(angle*Math.PI/180);
  source.drawImage(image,-width/2,-height/2,width,height);
  const output=document.createElement('canvas');
  const horizontal=Math.floor(rotated.width*side/100);
  const first=Math.floor(rotated.height*top/100);
  const last=Math.ceil(rotated.height*(100-bottom)/100);
  output.width=Math.max(1,rotated.width-2*horizontal);
  output.height=Math.max(1,last-first);
  const context=output.getContext('2d');
  if(contrast) context.filter='grayscale(1) contrast(1.28)';
  // Rectify a receipt that narrows vertically towards either end.
  const segments=keystone ? Math.min(output.height,96) : 1;
  for(let index=0;index<segments;index++) {
    const y=Math.floor(index*output.height/segments), end=Math.floor((index+1)*output.height/segments);
    const position=index/Math.max(1,segments-1);
    const trim=Math.round(output.width*Math.abs(keystone)/100*(keystone>0?1-position:position)/2);
    context.drawImage(rotated,horizontal+trim,first+y,output.width-2*trim,end-y,0,y,output.width,end-y);
  }
  rotated.width=0;rotated.height=0;
  return output;
}

export function recognizeReceiptResult(data) {
  const text=parseReceiptText(data.text);
  const spatial=readReceiptColumns(data.blocks);
  if(spatial.issues.includes('ambiguous-total')) text.paid='';
  if(spatial.paid && text.paid && spatial.paid!==text.paid.replace(/[٫,]/gu,'.')) spatial.issues.push('ambiguous-total');
  return {
    lines:spatial.lines.length>=text.lines.length?spatial.lines:text.lines,
    unparsed:[...new Set([...spatial.unparsed,...text.unparsed])].slice(0,60),
    paid:spatial.issues.includes('ambiguous-total')?'':text.paid||spatial.paid,
    day:text.day||spatial.day,tooManyLines:spatial.tooManyLines||text.tooManyLines,
    issues:spatial.issues,
  };
}

export function mergeReceiptPages(pages) {
  const lines=pages.flatMap(page=>page.lines);
  const payments=[...new Set(pages.filter(page=>page.paid).map(page=>page.paid.replace(/[٫,]/gu,'.')))];
  const days=[...new Set(pages.filter(page=>page.day).map(page=>page.day))];
  const ambiguous=payments.length>1||pages.some(page=>page.issues.includes('ambiguous-total'));
  return {lines:lines.slice(0,receiptLimit),unparsed:pages.flatMap(page=>page.unparsed).slice(0,60),
    paid:!ambiguous&&payments.length===1?payments[0]:'',day:days.length===1?days[0]:'',
    tooManyLines:lines.length>receiptLimit||pages.some(page=>page.tooManyLines),ambiguous};
}
