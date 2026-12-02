export type WorkspacePage='home'|'items'|'capture'|'locations'|'trips'|'search'|'settings';
const pages:Record<string,WorkspacePage>={'/':'home','/items':'items','/capture':'capture','/locations':'locations','/trips':'trips','/search':'search','/settings':'settings'};
export function workspacePage(pathname:string):WorkspacePage|null {
 const path=pathname.replace(/\/+$/,'')||'/';
 return cloudDetailId(path)?'items':Object.hasOwn(pages,path)?pages[path]:null;
}
export function effectiveWorkspacePage(pathname:string,canWrite:boolean):WorkspacePage {
 const page=workspacePage(pathname)??'home';
 return page==='capture'&&!canWrite?'items':page;
}

export function cloudDetailId(path:string):string|null{return /^\/items\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i.exec(path)?.[1]??null;}
