import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { chromium } from '@playwright/test';

const dist='.test-dist';
const runtime=(await readFile(join(dist,'app.js'),'utf8')).match(/local-ocr-[\w-]+\.js/)?.[0];
assert.ok(runtime,'Build the emulator app before the benchmark');
const baseline=execFileSync('git',['show','3303277:serverless/public/receipt-data.js']);
const mime={'.js':'text/javascript','.gz':'application/octet-stream','.wasm':'application/wasm'};
const probes={'baseline-receipt.js':baseline,
  'receipt-data.js':await readFile('public/receipt-data.js'),
  'receipt-layout.js':await readFile('public/receipt-layout.js'),
  'receipt-image.js':await readFile('public/receipt-image.js')};
const server=createServer(async (req,res)=>{
  const file=new URL(req.url,'http://local').pathname.slice(1);
  if(!file) {res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>MANZIL synthetic OCR benchmark</title>');return;}
  if(!/^(?:ocr-[a-f0-9]{16}\/)?[A-Z0-9_.-]+$/i.test(file)) {res.writeHead(404).end();return;}
  try {
    const data=Object.hasOwn(probes,file)?probes[file]:await readFile(join(dist,file));
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cache-Control':'no-store'}).end(data);
  } catch {res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({...(process.env.MANZIL_CHROME?{executablePath:process.env.MANZIL_CHROME}:{}),
    args:['--enable-precise-memory-info']});
  const base='http://127.0.0.1:'+server.address().port;
  const languages=['eng','ara','both'];
  const measurements=[];
  const sampleLimit=Number(process.env.MANZIL_OCR_CASES??20);
  const debug=process.env.MANZIL_OCR_DIAGNOSTIC==='yes';
  assert.ok(Number.isInteger(sampleLimit)&&sampleLimit>0&&sampleLimit<=20);
  for(const language of languages) {
    const page=await browser.newPage();
    const transfer=[];
    page.on('requestfinished',request=>{
      if(new URL(request.url()).pathname.startsWith('/ocr-')) transfer.push(request.sizes().catch(()=>null));
    });
    await page.goto(base);
    const report=await page.evaluate(async({runtime,language,sampleLimit,debug})=>{
      const {startOcr}=await import('./'+runtime);
      const previous=await import('./baseline-receipt.js');
      const {recognizeReceiptResult}=await import('./receipt-image.js');
      const {scaledDecimal}=await import('./receipt-data.js');
      const ascii=value=>language==='eng'?value:value.replace(/[0-9]/g,digit=>String.fromCharCode(1632+Number(digit))).replace('.', '٫');
      const formats=['clear-columns','clear-delimited','light-thermal','small-type','noisy-thermal'];
      const normalized=label=> label.normalize('NFKC').toLowerCase().replace(/[\u061c\u064b-\u065f\u0670\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'')
        .replace(/[أإآ]/gu,'ا').replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16)).replace(/[٫,]/gu,'.')
        .replace(/\s+/gu,' ').trim();
      const compact=label=>normalized(label).replace(/[^\p{L}\p{N}]+/gu,'');
      function edit(a,b) {
        let previous=Array.from({length:b.length+1},(_,index)=>index);
        for(let i=1;i<=a.length;i++) {
          const row=[i];
          for(let j=1;j<=b.length;j++) row.push(Math.min(row[j-1]+1,previous[j]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1)));
          previous=row;
        }
        return previous.at(-1);
      }
      const start=performance.now();
      const worker=await startOcr(()=>{},language);
      const initializationMs=Math.round(performance.now()-start);
      const samples=[];
      try {
        for(let id=0;id<sampleLimit;id++) {
          const style=formats[id%formats.length];
          const beforeHeap=performance.memory?.usedJSHeapSize??null;
          const names=language==='eng'?['Milk','Rice','Cooking oil','Water']:language==='ara'?['حليب','أرز','زيت طبخ','مياه']:
            ['Milk','أرز','Cooking oil','مياه'];
          const count=2+id%3, rows=[];
          for(let k=0;k<count;k++){
            const quantity=(k===1&&id%4===1)?0.5:(k+id)%3+1;
            const price=1.2+0.2*k+0.025*(id%7);
            rows.push({name:names[k],quantity,price:Math.round(price*1000),total:Math.round(quantity*price*1000)});
          }
          const total=rows.reduce((sum,row)=>sum+row.total,0);
          const canvas=document.createElement('canvas');canvas.width=850;canvas.height=170+(count+2)*64;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle=style==='light-thermal'?'#e5dfd2':'#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.fillStyle=style==='light-thermal'?'#62605b':'#151515';
          ctx.font=(style==='small-type'?'23':'38')+'px Arial';
          const rtl=language==='ara'||(language==='both'&&id%2===1);
          function at(value,x,y,align='left'){
            ctx.textAlign=align;ctx.direction=/^[\u0600-\u06ff]/u.test(value)?'rtl':'ltr';ctx.fillText(value,x,y);
          }
          const heading=language==='eng'?'KUWAIT MARKET':language==='ara'?'سوق الكويت':'سوق الكويت KUWAIT MARKET';
          at(heading,rtl?815:30,55,rtl?'right':'left');
          const date='2026-12-'+String(id+1).padStart(2,'0');at(date,32,107);
          const truth=[heading,date];
          for(const [k,row] of rows.entries()) {
            const qty=ascii(String(row.quantity));
            const unit=ascii((row.price/1000).toFixed(3));
            const line=ascii((row.total/1000).toFixed(3));
            if(style==='clear-delimited'){
              const text=[row.name+' | '+qty+' × '+unit,line].join(' | ');
              at(text,rtl?815:30,159+k*64,rtl?'right':'left');
              truth.push(text);
            } else {
              at(row.name,rtl?815:30,159+k*64,rtl?'right':'left');
              at(qty,rtl?475:375,159+k*64);
              at(unit,rtl?260:520,159+k*64);
              at(line,rtl?35:680,159+k*64);
              truth.push((rtl?[line,unit,qty,row.name]:[row.name,qty,unit,line]).join(' '));
            }
          }
          const totalLabel=language==='ara'?'المبلغ المدفوع':'GRAND TOTAL';
          const serialized=ascii((total/1000).toFixed(3));
          at(totalLabel,rtl?815:30,159+count*64,rtl?'right':'left');
          at(serialized,rtl?35:680,159+count*64);
          truth.push((rtl?[serialized,totalLabel]:[totalLabel,serialized]).join(' '));
          if(style==='noisy-thermal'){
            ctx.fillStyle='#222';
            for(let n=0;n<650;n++) {
              const x=(n*211+id*37)%canvas.width,y=(n*83+id*43)%canvas.height;
              ctx.globalAlpha=0.22;ctx.fillRect(x,y,2,1);
            }
            ctx.globalAlpha=1;
          }
          const tick=performance.now();
          const {data}=await worker.recognize(canvas,{}, {text:true,blocks:true});
          const elapsedMs=Math.round(performance.now()-tick);
          function score(result){
            const available=[...result.lines];
            let truePositive=0, matchedMoney=0;
            for(const wanted of rows){
              const rank=available.findIndex(item=>{
                const candidate=compact(item.label), label=compact(wanted.name);
                return candidate.length>=2 && edit(candidate,label)<=Math.floor(label.length*0.2);
              });
              if(rank<0) continue;
              const [line]=available.splice(rank,1);
              const price=scaledDecimal(line.unitPrice), total=scaledDecimal(line.total,{signed:true});
              if(price===wanted.price)matchedMoney++;
              if(total===wanted.total)matchedMoney++;
              if(scaledDecimal(line.quantity,{signed:true})===wanted.quantity*1000&&price===wanted.price&&total===wanted.total)truePositive++;
            }
            const totalMatch=scaledDecimal(result.paid,{signed:true})===total;
            const reconciled=totalMatch&&truePositive===rows.length&&result.lines.length===rows.length;
            return {truePositive,expectedLines:rows.length,predictedLines:result.lines.length,
              matchedMoney:matchedMoney+Number(totalMatch),expectedMoney:rows.length*2+1,totalMatch,reconciled};
          }
          const before=score(previous.parseReceiptText(data.text));
          const after=score(recognizeReceiptResult(data));
          const chars=normalized(truth.join(' '));
          const afterHeap=performance.memory?.usedJSHeapSize??null;
          samples.push({id,style,expectedCharacters:chars.length,characterEdits:edit(chars,normalized(data.text)),
            ...(debug?{syntheticTruth:truth,flattenedText:data.text,structured:recognizeReceiptResult(data),
                words:data.blocks?.flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines.flatMap(row=>row.words.map(word=>({text:word.text,confidence:word.confidence,bbox:word.bbox})))))}:{}),
            elapsedMs,jsHeapDeltaBytes:beforeHeap===null||afterHeap===null?null:afterHeap-beforeHeap,before,after});
          canvas.width=0;canvas.height=0;
        }
      } finally {await worker.terminate();}
      return {language,initializationMs,samples};
    },{runtime,language,sampleLimit,debug});
    report.ocrAssetResponseBytes=(await Promise.all(transfer)).reduce((total,stat)=>total+(stat?.responseBodySize??0),0);
    measurements.push(report);
    process.stderr.write(language+' samples: '+report.samples.length+'\n');
    await page.close();
  }
  process.stdout.write(JSON.stringify({dataset:'synthetic Kuwait-style 2026-12',comparison:'Same captured OCR output for both parsers. Character error includes reading order and formatting.',measurements},null,2));
} finally {
  await browser?.close();
  await new Promise(resolve=>{server.closeAllConnections();server.close(resolve);});
}
