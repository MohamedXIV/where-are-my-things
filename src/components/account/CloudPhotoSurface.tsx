import {useEffect,useRef,useState} from 'react';
import {PhotoSurface} from '../items/PhotoSurface';
import {downloadPhoto,MAX_THUMB_BYTES} from '../../services/photoService';
import type {BelongingCategory} from '../../domain/types';
export function CloudPhotoSurface({path,blob,alt,category,className}:{path?:string;blob?:Blob;alt:string;category?:BelongingCategory;className?:string}){
 const ref=useRef<HTMLDivElement>(null);const [visible,setVisible]=useState(false);const [image,setImage]=useState<{source:string|Blob;url:string}>();
 useEffect(()=>{if(!ref.current)return;if(!('IntersectionObserver' in window)){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'120px'});observer.observe(ref.current);return()=>observer.disconnect();},[]);
 useEffect(()=>{let active=true;let url:string|undefined;setImage(undefined);const source=blob??path;if(!visible||!source)return;
  void (blob?Promise.resolve(blob):downloadPhoto(path!,MAX_THUMB_BYTES)).then(b=>{if(active){url=URL.createObjectURL(b);setImage({source,url});}}).catch(()=>{});return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[visible,path,blob]);
 const url=image?.source===(blob??path)?image?.url:undefined;
 return <div ref={ref} className={className}><PhotoSurface key={url??'empty'} src={url} alt={alt} category={category} className="h-full w-full rounded-[inherit]"/></div>;
}
