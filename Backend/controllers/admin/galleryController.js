"use strict";

const path = require("path");

const createHttpError = (
  status,
  message
) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const sanitizeBaseName = (value) => {
  const suppliedName = String(
    value || ""
  )
    .normalize("NFKD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .trim();

  const withoutExtension =
    suppliedName.replace(
      /\.[a-z0-9]+$/i,
      ""
    );

  const safeName = withoutExtension
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  if (!safeName) {
    throw createHttpError(
      400,
      "A valid file name is required."
    );
  }

  return safeName;
};

const detectImageExtension = (
  buffer
) => {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 12
  ) {
    return null;
  }

  if (
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return ".jpg";
  }

  if (
    buffer
      .subarray(0, 8)
      .equals(
        Buffer.from([
          0x89,
          0x50,
          0x4e,
          0x47,
          0x0d,
          0x0a,
          0x1a,
          0x0a,
        ])
      )
  ) {
    return ".png";
  }

  const gifSignature = buffer
    .subarray(0, 6)
    .toString("ascii");

  if (
    gifSignature === "GIF87a" ||
    gifSignature === "GIF89a"
  ) {
    return ".gif";
  }

  if (
    buffer
      .subarray(0, 4)
      .toString("ascii") === "RIFF" &&
    buffer
      .subarray(8, 12)
      .toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }

  if (
    buffer
      .subarray(4, 8)
      .toString("ascii") === "ftyp"
  ) {
    const brand = buffer
      .subarray(8, 12)
      .toString("ascii");

    if (
      brand === "avif" ||
      brand === "avis"
    ) {
      return ".avif";
    }
  }

  return null;
};

const storage = require('../../services/galleryR2');
const sharp = require('sharp');
async function image(req) {
  const buffer=req.file?.buffer;
  const extension=detectImageExtension(buffer);
  if(!extension) throw createHttpError(400,'Select a supported image.');
  try { await sharp(buffer,{limitInputPixels:40000000}).metadata(); }
  catch { throw createHttpError(400,'Invalid or oversized image.'); }
  return {buffer,extension};
}
const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){console.error('[ADMIN GALLERY]',e.name,e.status||e.$metadata?.httpStatusCode);res.status(e.status||502).json({message:e.status?e.message:'Gallery storage operation failed.'});}};
const nameOf=req=>req.params.filename||req.params.id;
// Serialize mutations within this process. Deploy one API worker for gallery mutations.
let pending=Promise.resolve();
const mutate=fn=>wrap((req,res)=>{const task=pending.then(()=>fn(req,res));pending=task.catch(()=>{});return task;});
const getGalleryItems=wrap(async(req,res)=>{res.set('Cache-Control','no-store');res.json((await storage.list()).sort((a,b)=>new Date(b.modifiedAt)-new Date(a.modifiedAt)));});
const addGalleryItem=mutate(async(req,res)=>{const {buffer,extension}=await image(req);res.status(201).json(await storage.put(sanitizeBaseName(req.body.fileName)+extension,buffer));});
const updateGalleryItem=mutate(async(req,res)=>{const old=nameOf(req);const next=sanitizeBaseName(req.body.fileName)+path.extname(old).toLowerCase();const object=await storage.get(old);if(old===next){object.Body.destroy();return res.json(storage.item(old,object.ContentLength,object.LastModified));}if(object.ContentLength>15*1024*1024){object.Body.destroy();throw createHttpError(413,'Image exceeds gallery edit limit.');}const body=Buffer.from(await object.Body.transformToByteArray());const result=await storage.put(next,body);await storage.remove(old);res.json(result);});
const replaceGalleryItem=mutate(async(req,res)=>{const old=nameOf(req);const {buffer,extension}=await image(req);const previous=await storage.head(old);const next=path.parse(old).name+extension;const result=await storage.put(next,buffer,old===next?{IfMatch:previous.ETag}:undefined);if(old!==next)await storage.remove(old);res.json(result);});
const deleteGalleryItem=mutate(async(req,res)=>{const name=nameOf(req);await storage.head(name);await storage.remove(name);res.json({message:'Gallery image deleted.',filename:name});});
module.exports={getGalleryItems,addGalleryItem,updateGalleryItem,replaceGalleryItem,deleteGalleryItem};
