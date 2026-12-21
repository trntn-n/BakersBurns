'use strict';
const path=require('path');
require('dotenv').config(process.env.NODE_ENV==='production'?{path:path.resolve(__dirname,'../../../.env')}:{});
const fs=require('fs/promises');
const storage=require('../services/galleryR2');
(async()=>{const dir=path.resolve(__dirname,'../galleryuploads');const entries=await fs.readdir(dir,{withFileTypes:true});for(const entry of entries){if(!entry.isFile())continue;try{storage.key(entry.name);}catch{continue;}const data=await fs.readFile(path.join(dir,entry.name));try{await storage.put(entry.name,data);}catch(e){if(e.status!==409)throw e;}const existing=await storage.get(entry.name);const bytes=Buffer.from(await existing.Body.transformToByteArray());if(!bytes.equals(data))throw new Error('Existing R2 object differs: '+entry.name);console.log('Verified:',entry.name);}console.log('Migration complete; local originals retained.');})().catch(e=>{console.error('Migration failed:',e.message);process.exitCode=1;});
