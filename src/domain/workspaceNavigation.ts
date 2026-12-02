export type WorkspacePage='home'|'items'|'capture'|'locations'|'trips'|'search'|'settings';
const pages:Record<string,WorkspacePage>={'/':'home','/items':'items','/capture':'capture','/locations':'locations','/trips':'trips','/search':'search','/settings':'settings'};
export function workspacePage(pathname:string):WorkspacePage|null {
 const path=pathname.replace(/\/+$/,'')||'/';
 return Object.hasOwn(pages,path)?pages[path]:null;
}
export function effectiveWorkspacePage(pathname:string,canWrite:boolean):WorkspacePage {
 const page=workspacePage(pathname)??'home';
 return page==='capture'&&!canWrite?'items':page;
}
