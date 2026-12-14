import { createWorker } from 'tesseract.js';

export async function startOcr(onProgress, language='both') {
  const local=name=>new URL(MANZIL_OCR_PATH+name,location.href).href;
  const languages=language==='ara'?['ara']:language==='eng'?['eng']:['ara','eng'];
  return createWorker(languages,1,{
    workerPath:local('ocr-worker.js'),
    corePath:local('tesseract-core-lstm.wasm.js'),
    langPath:local('./'),
    workerBlobURL:false,
    cacheMethod:'write',
    logger:event=>onProgress(event.progress),
  });
}
