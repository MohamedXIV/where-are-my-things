import { MAX_PHOTO_BYTES,MAX_THUMB_BYTES } from './photoService';
const MAX_INPUT_BYTES=20*1024*1024;
const MAX_PIXELS=40_000_000;
const DIMENSIONS=[1280,960,640,320];
const QUALITIES=[0.82,0.68,0.52,0.38];
async function compress(file:Blob,dimensions:readonly number[],limit:number):Promise<Blob>{
 if(!file.type.startsWith('image/')||file.type==='image/svg+xml'||file.size<1||file.size>MAX_INPUT_BYTES)throw new Error('Unsupported image');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();
  await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(new Error('Cannot decode image'));img.src=url;});
  const w=img.naturalWidth,h=img.naturalHeight;
  if(!w||!h||w*h>MAX_PIXELS)throw new Error('Image dimensions exceed limit');
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Canvas unavailable');
  try{
   for(const size of dimensions){
    const ratio=Math.min(1,size/Math.max(w,h));
    canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for(const quality of QUALITIES){
     const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
     if(blob?.type==='image/jpeg'&&blob.size>0&&blob.size<=limit)return blob;
    }
   }
   throw new Error('Unable to compress image');
  }finally{canvas.width=0;canvas.height=0;}
 }finally{URL.revokeObjectURL(url);}
}

export const compressCloudPhoto=(file:File)=>compress(file,DIMENSIONS,MAX_PHOTO_BYTES);
export async function compressPhotoPair(file:File){const blob=await compressCloudPhoto(file);const thumb=await compress(blob,[320,240,160],MAX_THUMB_BYTES);return {blob,thumb};}
