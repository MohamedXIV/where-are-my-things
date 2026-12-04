import type {GroundPoint} from './spatialDocument';

export const SPATIAL_PALETTE={
 background:'#F1EFE9',floor:'#DFCDB1',corridor:'#C9C6B9',
 wallX:'#D0D9CD',wallZ:'#E0E5D9',outline:'#857C6D',
 linked:'#167B76',unlinked:'#969B96',highlight:'#D78B17',
} as const;

export type CutawaySide='minX'|'maxX'|'minZ'|'maxZ';
/** Show the far wall on each axis. Near walls never obstruct access to the room.
 * An exact centre-axis tie is deterministic, independent of previous frames. */
export function farCutawayWalls(center:GroundPoint,camera:GroundPoint):readonly [CutawaySide,CutawaySide]{
 return [camera.x>=center.x?'minX':'maxX',camera.z>=center.z?'minZ':'maxZ'];
}
