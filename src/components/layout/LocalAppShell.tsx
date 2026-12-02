import type {ReactNode} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../db/dexie';
import {useAppStore} from '../../store/useAppStore';
import {AppShell} from './AppShell';
export function LocalAppShell({children}:{children:ReactNode}){
 const spaces=useLiveQuery(()=>db.spaces.toArray(),[])??[];
 const activeSpaceId=useAppStore(s=>s.activeSpaceId);
 const setActiveSpaceId=useAppStore(s=>s.setActiveSpaceId);
 return <AppShell mode="local" spaces={spaces} activeSpaceId={activeSpaceId} onSpaceChange={setActiveSpaceId}>{children}</AppShell>;
}
