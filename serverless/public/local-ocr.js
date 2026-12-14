import { createWorker } from 'tesseract.js';

export async function startOcr(onProgress) {
  const local=name=>new URL(name,location.href).href;
  return createWorker(['ara','eng'],1,{
    workerPath:local('ocr-worker.js'),
    corePath:local('tesseract-core-lstm.wasm.js'),
    langPath:local('./'),
    workerBlobURL:false,
    cacheMethod:'none',
    logger:event=>onProgress(event.progress),
  });
}
