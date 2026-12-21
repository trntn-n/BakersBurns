'use strict';
const { S3Client, ListObjectsV2Command, HeadObjectCommand, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const path = require('path');
const prefix = 'gallery/';
const types = {'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif'};
function error(status,message){ return Object.assign(new Error(message),{status}); }
function key(name){ if(typeof name !== 'string' || !name || name.startsWith('.') || /[\\/\x00-\x1f\x7f]/.test(name) || !types[path.extname(name).toLowerCase()]) throw error(400,'Invalid gallery filename.'); return prefix+name; }
let clients;
function config(){ if(!clients){ const names=['R2_ACCOUNT_ID','R2_BUCKET_NAME','R2_READ_ACCESS_KEY_ID','R2_READ_SECRET_ACCESS_KEY','R2_WRITE_ACCESS_KEY_ID','R2_WRITE_SECRET_ACCESS_KEY']; for(const n of names) if(!process.env[n]) throw error(503,'Gallery storage is not configured.'); const make=role=>new S3Client({region:'auto',endpoint:`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,credentials:{accessKeyId:process.env[`R2_${role}_ACCESS_KEY_ID`],secretAccessKey:process.env[`R2_${role}_SECRET_ACCESS_KEY`]},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'}); clients={read:make('READ'),write:make('WRITE'),bucket:process.env.R2_BUCKET_NAME}; } return clients; }
async function send(role,Command,args){ const c=config(); try{return await c[role].send(new Command({Bucket:c.bucket,...args}));}catch(e){if(e.$metadata?.httpStatusCode===404) throw error(404,'Gallery image not found.'); if([409,412].includes(e.$metadata?.httpStatusCode)) throw error(409,'Gallery image changed or already exists.'); throw e;} }
function item(name,size,date){return {id:name,filename:name,image:[name],title:path.parse(name).name.replace(/[-_]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase()),description:'',size,modifiedAt:date?.toISOString()};}
async function list(){let token;const result=[];do{const page=await send('read',ListObjectsV2Command,{Prefix:prefix,ContinuationToken:token});for(const o of page.Contents||[]){const name=o.Key.slice(prefix.length);try{key(name);}catch{continue;}result.push(item(name,o.Size,o.LastModified));}token=page.NextContinuationToken;}while(token);return result;}
const head=name=>send('read',HeadObjectCommand,{Key:key(name)});
const get=name=>send('read',GetObjectCommand,{Key:key(name)});
async function put(name,body,condition={IfNoneMatch:'*'}){await send('write',PutObjectCommand,{Key:key(name),Body:body,ContentType:types[path.extname(name).toLowerCase()],...condition});return item(name,body.length,new Date());}
const remove=name=>send('write',DeleteObjectCommand,{Key:key(name)});
async function serve(req,res){try{const name=req.params.filename;const object=await get(name);res.set({'Content-Type':types[path.extname(name).toLowerCase()],'Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'});if(object.ContentLength!==undefined)res.set('Content-Length',String(object.ContentLength));const {pipeline}=require('stream/promises');await pipeline(object.Body,res);}catch(e){if(res.headersSent||res.destroyed){res.destroy();return;}res.status(e.status||502).json({message:e.status===404?'Gallery image not found.':'Unable to load gallery image.'});}}
module.exports={list,head,get,put,remove,serve,key,item};
