// Server-only maintenance primitive, not imported by the web bundle.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function cleanRevokedPhotos({list,remove},limit=50){
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Invalid cleanup batch size');
 const rows=await list(limit);
 if(!Array.isArray(rows)||rows.length>limit)throw Error('Invalid cleanup manifest');
 const seen=new Set(),paths=[];
 for(const r of rows){
  if(![r.photoId,r.spaceId,r.itemId].every(id=>typeof id==='string'&&uuid.test(id))||seen.has(r.photoId)||!Array.isArray(r.paths)||r.paths.length<1||r.paths.length>2)throw Error('Invalid cleanup row');
  seen.add(r.photoId);
  const prefix=r.spaceId+'/'+r.itemId+'/'+r.photoId;
  for(const path of r.paths){
   if(![prefix+'.jpg',prefix+'.thumb.jpg'].includes(path)||paths.includes(path))throw Error('Invalid cleanup path');
   paths.push(path);
  }
 }
 if(paths.length)await remove(paths);
 // Do not mark a tombstone erased: the next sweep discovers any late upload.
 return {photos:rows.length,requestedPaths:paths.length};
}
