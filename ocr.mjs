import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {createWorker} from 'tesseract.js';
import chinese from '@tesseract.js-data/chi_sim';
import english from '@tesseract.js-data/eng';

// Keep recognition local, including language packs. Serialize large jobs.
let tail=Promise.resolve();
export function recognize(parser,pages,signal){
  const job=tail.then(async()=>{
    signal?.throwIfAborted();
    const langPath=fs.mkdtempSync(path.join(os.tmpdir(),'vl-ocr-'));
    let worker;
    const result={};
    try{
      for(const lang of [chinese,english]){
        const name=lang.code+'.traineddata.gz';
        fs.copyFileSync(path.join(lang.langPath,'..','4.0.0_best_int',name),path.join(langPath,name));
      }
      worker=await createWorker('chi_sim+eng',1,{langPath,cacheMethod:'none',errorHandler:()=>{}});
      for(const n of pages){
        signal?.throwIfAborted();
        const shot=await parser.getScreenshot({partial:[n],desiredWidth:1450,imageBuffer:true,imageDataUrl:false});
        const {data}=await worker.recognize(shot.pages[0].data);
        result[n]=data.text.replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g,'').trim();
      }
      return result;
    }finally{await worker?.terminate();fs.rmSync(langPath,{recursive:true,force:true})}
  });
  tail=job.catch(()=>{});
  return job;
}
