export const FURNITURE_PALETTES=['natural','walnut','white','sage','slate'] as const;
export const SUBDIVISION_LIMITS={min:1,max:8} as const;
const subdivisions={
 'nightstand-v1':{kind:'drawer',count:2},
 'drawer-unit-v1':{kind:'drawer',count:4},
 'wardrobe-v1':{kind:'shelf',count:3},
 'shelf-v1':{kind:'shelf',count:4},
 'cabinet-v1':{kind:'shelf',count:2},
} as const;
export function subdivisionSpec(templateId:string){
 return Object.hasOwn(subdivisions,templateId)?subdivisions[templateId as keyof typeof subdivisions]:undefined;
}
