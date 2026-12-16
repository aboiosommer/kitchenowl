const digits = value => value.replace(/[٠-٩۰-۹]/g, digit=>String(digit.charCodeAt(0)%16));
export const receiptLimit=112;
const MAX_AMOUNT = 100_000_000;
const clean = text => digits(text.normalize('NFKC')).trim().replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'').replace(/\s+/gu,' ');
const identifier = value => typeof value==='string' && /^[a-z0-9_-]{1,128}$/.test(value);
export function scaledDecimal(value, {signed=false}={}) {
  if (typeof value!=='string') return null;
  const text=clean(value).replace(/[٫,]/gu,'.').replace(/[−–]/gu,'-');
  const match=/^(-?)(\d{1,6})(?:\.(\d{1,3}))?$/.exec(text);
  if (!match || (!signed && match[1])) return null;
  const amount=Number(match[2])*1000+Number((match[3]??'').padEnd(3,'0'));
  return amount<=MAX_AMOUNT ? (match[1]?-amount:amount) : null;
}
export function decimalText(amount) {
  if (!Number.isInteger(amount)) return '';
  const absolute=Math.abs(amount);
  return (amount<0?'-':'')+Math.floor(absolute/1000)+'.'+String(absolute%1000).padStart(3,'0');
}
export function multiplyFils(quantityMilli, unitFils) {
  if (![quantityMilli,unitFils].every(Number.isSafeInteger)) return null;
  const magnitude=BigInt(Math.abs(quantityMilli))*BigInt(Math.abs(unitFils));
  const amount=Number((magnitude+500n)/1000n)*Math.sign(quantityMilli)*Math.sign(unitFils);
  return Number.isSafeInteger(amount)?amount:null;
}
function safeLabel(text, length) {
  if(typeof text!=='string') return '';
  const result=clean(text).slice(0,length);
  if (/\d(?:[\s-]?\d){11,}|\b(?:card|loyalty|transaction\s+id|payment\s+ref)\b|بطاقة|عضوية|رقم العملية/iu.test(result)) return '';
  return result.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'');
}
export function validateReceipt(input, today) {
  const issues=[];
  const retailer=safeLabel(input.retailer,80);
  const day=input.day;
  const isoDate=typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(day+'T00:00:00Z') : null;
  if (!retailer) issues.push('retailer');
  if (!isoDate || !Number.isFinite(+isoDate) || isoDate.toISOString().slice(0,10)!==day || day>today || day<'2000-01-01') issues.push('date');
  if (!Array.isArray(input.lines) || input.lines.length<1 || input.lines.length>receiptLimit) issues.push('line-count');
  const lines=[];
  for (const [index,row] of (input.lines??[]).slice(0,receiptLimit).entries()) {
    const label=safeLabel(row.label,100);
    const quantity=scaledDecimal(row.quantity,{signed:true});
    const unitPrice=scaledDecimal(row.unitPrice);
    const discount=row.discount ? scaledDecimal(row.discount) : 0;
    const total=scaledDecimal(row.total,{signed:true});
    const unit=row.unit;
    if (!label || quantity===null || quantity===0 || unitPrice===null || discount===null || total===null ||
        !['حبة','كغ','لتر','عبوة','علبة','كرتون','ربطة','غرام'].includes(unit)) {issues.push('line-'+(index+1));continue;}
    if (multiplyFils(quantity,unitPrice)-discount!==total) issues.push('arithmetic-'+(index+1));
    lines.push({label,quantityMilli:quantity,unit,unitFils:unitPrice,discountFils:discount,totalFils:total,
      genericId:identifier(row.genericId)?row.genericId:null, commercialId:identifier(row.commercialId)?row.commercialId:null});
  }
  const paid=scaledDecimal(input.paid,{signed:true});
  const discounts=input.discounts ? scaledDecimal(input.discounts) : 0;
  const fees=input.fees ? scaledDecimal(input.fees) : 0;
  const subtotal=lines.reduce((sum,row)=>sum+row.totalFils,0);
  if (paid===null || discounts===null || fees===null || subtotal-discounts+fees!==paid) issues.push('total');
  return {issues,record:issues.length ? null : {schema:1,retailer,day,currency:'KWD',lines,subtotalFils:subtotal,
    discountFils:discounts,feeFils:fees,totalFils:paid}};
}

const totalLine=/^(?:grand total|amount paid|net total|الإجمالي|الاجمالي|المبلغ المدفوع|المجموع النهائي)\s*[:|]?\s*(?:KWD\s*)?(-?\d+(?:[.,٫]\d{1,3})?)(?:\s*(?:KWD|د[. ]?ك[.]?))?$/iu;
const qtyLine=/^(.{2,100}?)\s*\|\s*(-?\d+(?:[.,٫]\d{1,3})?)\s*([\p{L} ]{0,12})\s*[x×]\s*(\d+(?:[.,٫]\d{1,3})?)\s*\|\s*(-?\d+(?:[.,٫]\d{1,3})?)$/iu;
const unitMap={kg:'كغ',g:'غرام',l:'لتر',pc:'حبة',pcs:'حبة','كغ':'كغ','غرام':'غرام','عبوة':'عبوة','لتر':'لتر'};
export function parseReceiptText(text) {
  const lines=[], unparsed=[];
  let paid='', day='';
  for (const source of String(text).slice(0,20_000).split(/\r?\n/).slice(0,200)) {
    const row=clean(source);
    if (!row) continue;
    const total=totalLine.exec(row);
    if (total) { paid=total[1]; continue; }
    const date=/(?:^|\s)(20\d{2})[-/](\d{2})[-/](\d{2})(?:\s|$)/u.exec(row);
    if (date && !day) {day=date.slice(1).join('-');continue;}
    const item=qtyLine.exec(row);
    if (item && safeLabel(item[1],100)) {
      lines.push({label:item[1],quantity:item[2],unit:unitMap[item[3].trim().toLowerCase()]??'حبة',unitPrice:item[4],discount:'',total:item[5],genericId:null});
    } else if (safeLabel(row,140)) unparsed.push(safeLabel(row,140));
  }
  return {lines:lines.slice(0,receiptLimit),tooManyLines:lines.length>receiptLimit,unparsed:unparsed.slice(0,40),paid,day};
}
function canonicalLine(line) {
  return JSON.stringify([clean(line.label).toLowerCase(),line.quantityMilli,line.unit,line.unitFils,line.discountFils,line.totalFils]);
}
export function orderedReceiptLines(lines) {
  return [...lines].sort((a,b)=>{
    const first=canonicalLine(a), second=canonicalLine(b);
    return first===second ? 0 : first<second ? -1 : 1;
  });
}
export async function receiptFingerprint(record, distinctiveReference='') {
  const lines=orderedReceiptLines(record.lines).map(canonicalLine);
  const summary=JSON.stringify([record.retailer.toLowerCase(),record.day,record.totalFils,
    record.discountFils,record.feeFils,clean(distinctiveReference).slice(0,80),lines]);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(summary));
  return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
export function summarizeReceipts(receipts, month) {
  const retailers=new Map();
  let paidFils=0, count=0;
  for (const receipt of receipts) {
    if (!receipt.day.startsWith(month+'-')) continue;
    count++; paidFils+=receipt.totalFils;
    retailers.set(receipt.retailer,(retailers.get(receipt.retailer)??0)+receipt.totalFils);
  }
  return {paidFils,count,retailers:[...retailers].sort((a,b)=>b[1]-a[1])};
}
