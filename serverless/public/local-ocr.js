import { createWorker } from 'tesseract.js';

export async function startOcr(onProgress, language='eng') {
  const local=name=>new URL(MANZIL_OCR_PATH+name,location.href).href;
  if (language !== 'eng' && !MANZIL_EXPERIMENTAL_ARABIC_OCR) {
    throw new Error('Experimental Arabic OCR is disabled');
  }
  const languages=language==='ara'?['ara']:language==='both'?['ara','eng']:['eng'];
  return createWorker(languages,1,{
    workerPath:local('ocr-worker.js'),
    corePath:local('tesseract-core-lstm.wasm.js'),
    langPath:local('./'),
    workerBlobURL:false,
    cacheMethod:'write',
    logger:event=>onProgress(event.progress),
  });
}
