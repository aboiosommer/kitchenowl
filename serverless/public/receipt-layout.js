import { scaledDecimal, decimalText, multiplyFils, receiptLimit } from './receipt-data.js';

const tidy=value=>String(value??'').normalize('NFKC').replace(/[٠-٩۰-۹]/g,a=>String(a.charCodeAt(0)%16))
  .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'')
  .replace(/[\u064b-\u065f\u0670\u0640]/gu,'').replace(/[أإآ]/gu,'ا').trim();
const amountToken=/^-?\d+(?:[.,٫]\d{1,3})?$/u;
const fareTokens=/(?:\bKWD\b|د\s*[.،]?\s*ك\s*[.،]?)/giu;
const dash=/[−–]/gu;
const amountText=text=>tidy(text).replace(dash,'-').replace(/[٫,]/gu,'.').trim();
const sensitive=/(?:\d(?:[ -]?\d){11,}|\b(?:card|loyalty|transaction|receipt\s*no|cashier|payment\s*ref)\b|بطاق[ةه]|العضوي[ةه]|رقم\s*(?:العملية|الفاتورة))/iu;
const totalLabels=/(?:grand\s*total|amount\s*paid|net\s*total|total\s*paid|المبلغ\s*المدفوع|المجموع\s*النهاي[يئ]|(?:صافي\s*)?(?:الاجمال[يى]|الاجمال))$/iu;
const totalExclusions=/(?:sub\s*total|خصم|discount|الباقي|التغيير|توفير|مدفوع\s*نقدا)/iu;
const datePattern=/(?:^|\s)(20\d{2})[-/](\d{2})[-/](\d{2})(?:\s|$)/u;
const knownUnit={kg:'كغ',g:'غرام',l:'لتر',pc:'حبة',pcs:'حبة',pack:'عبوة','كغ':'كغ','كجم':'كغ','غرام':'غرام','لتر':'لتر','حبة':'حبة','عبوة':'عبوة'};

function labelOf(text) {
  const r=tidy(text).replace(fareTokens,'').replace(/[|:؛]/gu,' ').replace(/\s+/gu,' ').trim();
  return /\p{L}{2}/u.test(r) && !sensitive.test(r) ? r.slice(0,100) : '';
}

export function receiptBands(blocks) {
  const words=[];
  for(const block of blocks??[]) for(const para of block.paragraphs??[]) for(const line of para.lines??[]) {
    for(const word of line.words??[]) {
      const box=word.bbox;
      if(typeof word.text==='string' && word.text.trim() && box &&
        [box.x0,box.y0,box.x1,box.y1].every(Number.isFinite) && box.x1>box.x0 && box.y1>box.y0) {
        words.push({text:word.text,x:box.x0,y:(box.y0+box.y1)/2,h:box.y1-box.y0,confidence:word.confidence});
      }
      if(words.length>=5500) break;
    }
    if(words.length>=5500) break;
  }
  const result=[];
  for(const word of words.sort((a,b)=>a.y-b.y)) {
    const previous=result.at(-1);
    if(previous && Math.abs(previous.y-word.y)<=Math.max(2,Math.min(previous.h,word.h)*0.46)) {
      previous.y=(previous.y*previous.words.length+word.y)/(previous.words.length+1);
      previous.words.push(word);
    } else result.push({y:word.y,h:word.h,words:[word]});
  }
  return result.slice(0,400).map(row=>row.words.sort((a,b)=>a.x-b.x));
}

function interpretQuantityColumns(values) {
  if(values.length!==3 || values.filter(value=>/[.]/u.test(value)).length<2) return null;
  const arrangements=[[0,1,2],[2,1,0]];
  const matching=new Map();
  for(const [q,u,t] of arrangements) {
    const quantity=scaledDecimal(values[q],{signed:true}), price=scaledDecimal(values[u]), total=scaledDecimal(values[t],{signed:true});
    if (quantity && price!==null && total!==null && multiplyFils(quantity,price)===total) {
      const examined=[quantity,price,total];
      matching.set(JSON.stringify(examined),examined);
    }
  }
  return matching.size===1 ? [...matching.values()][0] : null;
}

export function readReceiptColumns(blocks) {
  const output={lines:[],unparsed:[],paid:'',day:'',issues:[]};
  for(const words of receiptBands(blocks)) {
    const joined=words.map(word=>word.text).join(' ');
    if(sensitive.test(tidy(joined))) continue;
    const date=datePattern.exec(tidy(joined));
    if(date&&!output.day) {output.day=date.slice(1).join('-');continue;}
    const hasUncertainNumber=words.some(word=>Number.isFinite(word.confidence)&&word.confidence<25&&amountToken.test(amountText(word.text)));
    const tokens=words.map(word=>tidy(word.text).replace(fareTokens,'').replace(/^[|:]+|[|:]+$/gu,''))
      .flatMap(token=>token.includes('|') ? token.split('|') : [token]).filter(Boolean);
    const values=tokens.map(amountText).filter(value=>amountToken.test(value));
    const isNumeric=token=>amountToken.test(amountText(token));
    const labels=tokens.filter(token=>!isNumeric(token)&&!/^[xX×]$/u.test(token));
    const forward=labels.join(' '), backward=[...labels].reverse().join(' ');
    const stripped=text=>text.replace(/[|:،]+/gu,' ').replace(/\s+/gu,' ').trim();
    if(!hasUncertainNumber && values.length===1 && !totalExclusions.test(joined) &&
      [stripped(forward),stripped(backward)].some(label=>totalLabels.test(label))) {
      if(output.paid && output.paid!==values[0]) output.issues.push('ambiguous-total');
      else output.paid=values[0];
      continue;
    }
    const rtl=labels.filter(token=>/[\u0600-\u06ff]/u.test(token)).length>labels.length/2;
    const descriptor=rtl ? [...labels].reverse() : labels;
    const unitKey=descriptor.find(token=>Object.hasOwn(knownUnit,token.toLowerCase()));
    const label=labelOf(descriptor.filter(token=>token!==unitKey).join(' '));
    const parsed=!hasUncertainNumber&&interpretQuantityColumns(values);
    if(label && parsed && !totalExclusions.test(joined) &&
      ![stripped(forward),stripped(backward)].some(candidate=>totalLabels.test(candidate)) &&
      !/^(?:cash|change|tax|vat|subtotal|السعر|الكمية|الضريبة|المجموع)/iu.test(label)) {
      const [quantity,unitPrice,total]=parsed;
      output.lines.push({label,quantity:decimalText(quantity),unit:knownUnit[unitKey?.toLowerCase()]??'حبة',
        unitPrice:decimalText(unitPrice),discount:'',total:decimalText(total),genericId:null});
    } else if(label) output.unparsed.push(tidy(joined).slice(0,140));
  }
  if(output.issues.includes('ambiguous-total')) output.paid='';
  output.tooManyLines=output.lines.length>receiptLimit;
  output.lines=output.lines.slice(0,receiptLimit);
  output.unparsed=output.unparsed.slice(0,60);
  return output;
}
