'use strict';
const storage=require('../../services/galleryR2');
async function getUserGallery(req,res){try{const items=await storage.list();items.sort((a,b)=>a.filename.localeCompare(b.filename,undefined,{numeric:true,sensitivity:'base'}));res.set('Cache-Control','public, max-age=60');res.json(items);}catch(e){console.error('[USER GALLERY]',e.name,e.status||e.$metadata?.httpStatusCode);res.status(502).json({message:'Unable to load the gallery.'});}}
module.exports={getUserGallery};
