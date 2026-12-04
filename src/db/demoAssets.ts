import key from '../assets/images/item_red_key_1795878543901.jpg';
import charger from '../assets/images/item_laptop_charger_1795878544470.jpg';
import passport from '../assets/images/item_passport_wallet_1795878545306.jpg';
import suitcase from '../assets/images/item_carryon_suitcase_1795878546728.jpg';
import wardrobe from '../assets/images/loc_cairo_wardrobe_1795878547806.jpg';
import box from '../assets/images/item_winter_box_1795878548378.jpg';
export const demoAssets:Record<string,string>={
 '/src/assets/images/item_red_key_1795878543901.jpg':key,
 '/src/assets/images/item_laptop_charger_1795878544470.jpg':charger,
 '/src/assets/images/item_passport_wallet_1795878545306.jpg':passport,
 '/src/assets/images/item_carryon_suitcase_1795878546728.jpg':suitcase,
 '/src/assets/images/loc_cairo_wardrobe_1795878547806.jpg':wardrobe,
 '/src/assets/images/item_winter_box_1795878548378.jpg':box,
};
for(const url of Object.values(demoAssets))demoAssets[url]=url;

/** Normalize known legacy sample URLs to the single precached copy.
 * User photos, signed URLs and arbitrary external URLs are unchanged. */
export function resolveDemoAssetUrl(value:string|undefined):string|undefined {
 return value&&Object.hasOwn(demoAssets,value)?demoAssets[value]:value;
}
