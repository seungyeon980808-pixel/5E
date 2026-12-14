const fs=require('node:fs');
const path=require('node:path');

function findVoiceModel(saved,folders){
  if(saved && fs.statSync(saved,{throwIfNoEntry:false})?.isFile())return saved;
  // Only multilingual whisper.cpp models, never the bundled test stub.
  for(const dir of folders){
    let files;
    try{files=fs.readdirSync(dir,{withFileTypes:true})}catch{continue}
    for(const name of files.filter(f=>f.isFile()).map(f=>f.name).sort()){
      if(!/^ggml-(base|small|medium|large(?:-v[123])?(?:-turbo)?|tiny)(?:-q\d+_\d+)?\.bin$/i.test(name))continue;
      const model=path.join(dir,name);
      if(fs.statSync(model,{throwIfNoEntry:false})?.size>10_000_000)return model;
    }
  }
  return null;
}
module.exports={findVoiceModel};
