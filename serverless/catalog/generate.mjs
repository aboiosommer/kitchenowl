import { readFile, readdir } from 'node:fs/promises';
import { normalizeSearch } from '../public/catalog-search.js';

const catalogDir = new URL('./', import.meta.url);
export const catalogVersion = '3.0.0';
const include = {
  vegetables: ['الخضار والأعشاب', 'Vegetables and herbs', 'leaf'],
  fruit: ['الفاكهة والتمور', 'Fruit and dates', 'fruit'],
  dairy: ['الألبان والبيض', 'Dairy and eggs', 'milk'],
  meat: ['اللحوم والدواجن', 'Meat and poultry', 'meat'],
  seafood: ['الأسماك والمأكولات البحرية', 'Fish and seafood', 'fish'],
  bakery: ['المخبوزات', 'Bakery', 'bread'],
  grains: ['الأرز والحبوب والبقول', 'Rice, grains and pulses', 'grain'],
  spices: ['البهارات والأعشاب', 'Spices and seasonings', 'spice'],
  preserves: ['المعلبات والمحفوظات', 'Canned and preserved foods', 'jar'],
  condiments: ['الزيوت والصلصات', 'Oils and condiments', 'jar'],
  frozen: ['الأطعمة المجمدة', 'Frozen food', 'snow'],
  beverages: ['القهوة والشاي والمشروبات', 'Coffee, tea and beverages', 'cup'],
  snacks: ['الوجبات الخفيفة والحلويات', 'Snacks and confectionery', 'cookie'],
  baking: ['مستلزمات الطبخ والخَبز', 'Cooking and baking ingredients', 'bread'],
  cleaning: ['التنظيف والغسيل', 'Cleaning and laundry', 'spray'],
  care: ['النظافة والعناية الشخصية', 'Personal hygiene and care', 'care'],
  baby: ['الأطفال والأمومة', 'Baby and maternity', 'baby'],
  kitchen: ['المطبخ والمنزل', 'Kitchen and household supplies', 'home'],
  disposables: ['المناديل والاستخدام الواحد', 'Tissues and disposables', 'paper'],
  pets: ['مستلزمات الحيوانات الأليفة', 'Pet supplies', 'paw'],
  stationery: ['المدرسة والقرطاسية', 'School and stationery', 'pencil'],
  firstaid: ['الإسعافات الأولية', 'First-aid supplies', 'cross'],
  seasonal: ['المواسم والرحلات', 'Seasonal and outdoor essentials', 'sun'],
};
const profiles = {
  produce: ['كغ','غرام','حبة','عبوة'],
  bunch: ['ربطة','غرام','عبوة','حبة'],
  weight: ['كغ','غرام','عبوة'],
  liquid: ['لتر','عبوة','علبة','كرتون'],
  pack: ['عبوة','علبة','حبة','كرتون'],
  small: ['عبوة','غرام','علبة'],
  tin: ['علبة','عبوة','كرتون'],
  jar: ['عبوة','علبة','غرام'],
  piece: ['حبة','عبوة','علبة'],
};
const stapleIds = new Set(('apple bananas bread rice basmati_rice milk eggs manzil_labneh manzil_laban manzil_yogurt cheese beef chicken chicken_breast manzil_lamb manzil_minced_meat manzil_zubaidi shrimp potatoes tomatoes cucumber carrots onion garlic lettuce mint parsley cauliflower watermelon olive_oil manzil_tea manzil_arabic_coffee manzil_tissues dish_soap detergent manzil_diapers manzil_flour canned_tuna tomato_paste tahini pita_bread water manzil_garbage_bags').split(' '));

const legacyGroups = {
  'vegetables/roots': 'beetroot baby_potatoes carrots potatoes garlic onion',
  'vegetables/leafy': 'arugula baby_spinach lettuce brussels_sprouts',
  'vegetables/fruiting': 'butternut_squash chili_pepper cucumber eggplant manzil_okra tomatoes zucchini',
  'vegetables/stems': 'asparagus broccoli cauliflower',
  'vegetables/herbs': 'basil manzil_coriander mint parsley',
  'fruit/orchard': 'apple apricots cherries grapes',
  'fruit/citrus': 'lemon orange',
  'fruit/tropical': 'avocado bananas watermelon',
  'fruit/berries-dates': 'dates strawberries',
  'dairy/milk-yogurt': 'milk manzil_laban manzil_yogurt manzil_labneh butter cream condensed_milk',
  'dairy/cheese': 'börek_cheese buffalo_mozzarella camembert cheddar cheese manzil_white_cheese manzil_halloumi',
  'dairy/eggs-chilled': 'eggs',
  'meat/poultry': 'chicken chicken_breast chicken_thighs chicken_wings',
  'meat/beef': 'beef manzil_minced_meat',
  'meat/lamb-goat': 'manzil_lamb',
  'meat/deli': 'bockwurst',
  'seafood/gulf-fish': 'manzil_hamour manzil_zubaidi',
  'seafood/fish': 'manzil_salmon',
  'seafood/shellfish': 'shrimp',
  'bakery/flatbread': 'pita_bread manzil_tortilla',
  'bakery/loaves': 'baguette bread buns burger_buns manzil_samoon white_bread',
  'bakery/pastry': 'cake',
  'grains/rice': 'basmati_rice rice',
  'grains/grains': 'manzil_bulgur manzil_oats',
  'grains/legumes': 'beans black_beans chickpeas lentils red_lentils',
  'grains/pasta': 'asian_egg_noodles asian_noodles manzil_pasta',
  'spices/seeds': 'cardamom cinnamon bay_leaf manzil_saffron',
  'spices/ground': 'chili_powder manzil_salt',
  'spices/blends': 'manzil_machboos_spices manzil_zaatar',
  'preserves/vegetables': 'canned_tomato canned_beans canned_peas manzil_foul manzil_chickpeas chopped_tomatoes chunky_tomatoes tomato_paste',
  'preserves/fish-meals': 'canned_tuna canned_soup chicken_broth beef_broth',
  'preserves/sweet': 'canned_apricots canned_mandarins canned_pineapple apple_pulp applesauce',
  'condiments/oils': 'canola_oil cooking_oil olive_oil',
  'condiments/vinegar': 'balsamic_vinegar caesar_dressing',
  'condiments/sauces': 'aioli burger_sauces tahini hummus manzil_moutabal',
  'frozen/produce': 'manzil_frozen_vegetables potato_wedges',
  'frozen/ready': 'bakefish burger_patties chicken_nuggets fish_sticks',
  'beverages/coffee': 'manzil_arabic_coffee',
  'beverages/tea': 'manzil_tea',
  'beverages/juice': 'beer coke manzil_juice sparkling_water water',
  'snacks/nuts': 'cashews manzil_nuts chia_seeds',
  'snacks/savory': 'potato_chips',
  'snacks/sweets': 'butter_cookies manzil_biscuits chewing_gum cashew_butter',
  'baking/flours': 'manzil_flour',
  'baking/leavening': 'baking_cocoa baking_powder baking_soda baking_yeast',
  'baking/sweeteners-flavor': 'agave_syrup brown_sugar cane_sugar manzil_sugar cake_icing',
  'baking/mixes': 'baking_mix breadcrumbs',
  'cleaning/surface': 'manzil_floor_cleaner',
  'cleaning/kitchen': 'dish_soap manzil_sponge',
  'cleaning/bath': 'bathroom_cleaner',
  'cleaning/laundry': 'detergent manzil_laundry_softener',
  'care/oral': 'manzil_toothpaste',
  'care/hair': 'manzil_shampoo',
  'care/skin': 'bodywash hand_soap soap',
  'care/grooming': 'manzil_deodorant',
  'baby/feeding': 'manzil_baby_formula',
  'baby/diaper-bath': 'manzil_baby_wipes manzil_diapers',
  'kitchen/home': 'batteries button_cells',
  'disposables/paper': 'manzil_tissues toilet_paper',
  'disposables/wraps': 'baking_paper manzil_garbage_bags',
  'firstaid/wound': 'blister_plaster',
  'firstaid/home': 'aspirin',
  'seasonal/ramadan': 'birthday_card',
};
const legacyNames = {
  agave_syrup:['شراب الأغاف','Agave syrup'],
  aioli:['صلصة آيولي','Aioli sauce'],
  apple_pulp:['لب تفاح غير محلى','Unsweetened apple pulp'],
  applesauce:['صلصة تفاح','Applesauce'],
  apricots:['مشمش','Apricots'],
  asparagus:['هليون','Asparagus'],
  asian_egg_noodles:['شعيرية بيض صينية','Chinese egg noodles'],
  asian_noodles:['شعيرية آسيوية','Asian noodles'],
  bakefish:['سمك مخبوز مجمد','Frozen baked fish'],
  baking_cocoa:['كاكاو للخبز','Baking cocoa'],
  baking_mix:['خليط خبز متعدد الاستخدامات','All-purpose baking mix'],
  baking_paper:['ورق خبز','Baking parchment'],
  basil:['ريحان','Basil'],
  beer:['شراب شعير غير كحولي','Non-alcoholic malt beverage'],
  beetroot:['شمندر','Beetroot'],
  bockwurst:['سجق بوكفورست حلال','Halal bockwurst sausage'],
  breadcrumbs:['بقسماط مطحون','Breadcrumbs'],
  buns:['خبز كعك','Kaak bread rings'],
  button_cells:['بطاريات زرية','Button cell batteries'],
  burger_patties:['أقراص برغر مجمدة مشكلة','Frozen mixed-meat burger patties'],
  cake_icing:['كريمة تزيين كيك','Cake icing'],
  canned_tomato:['طماطم كاملة معلبة','Whole canned tomatoes'],
  chickpeas:['حمص جاف','Dried chickpeas'],
  chopped_tomatoes:['طماطم مكعبات معلبة','Canned diced tomatoes'],
  chunky_tomatoes:['طماطم معلبة بقطع كبيرة','Canned chunky tomatoes'],
  coke:['كولا','Cola'],
  cream:['قشطة','Table cream'],
  detergent:['منظف غسيل الملابس','Laundry detergent'],
  manzil_baby_formula:['حليب رضّع','Infant formula'],
  manzil_baby_wipes:['مناديل أطفال مبللة','Baby wipes'],
  manzil_biscuits:['بسكويت','Biscuits'],
  manzil_chickpeas:['حمص حب معلب','Canned chickpeas'],
  manzil_deodorant:['مزيل عرق','Deodorant'],
  manzil_diapers:['حفاضات أطفال','Baby diapers'],
  manzil_floor_cleaner:['منظف الأرضيات','Floor cleaner'],
  manzil_flour:['طحين متعدد الاستخدامات','All-purpose flour'],
  manzil_foul:['فول معلب','Canned fava beans'],
  manzil_garbage_bags:['أكياس نفايات','Garbage bags'],
  manzil_hamour:['سمك هامور','Grouper'],
  manzil_juice:['عصير فواكه','Fruit juice'],
  manzil_laban:['لبن','Laban drink'],
  manzil_minced_meat:['لحم مفروم','Minced meat'],
  manzil_moutabal:['متبل باذنجان','Eggplant moutabal'],
  manzil_nuts:['مكسرات مشكلة','Mixed nuts'],
  manzil_samoon:['صمون','Samoon bread'],
  manzil_sponge:['إسفنج تنظيف','Cleaning sponge'],
  manzil_tea:['شاي','Tea'],
  manzil_tissues:['مناديل ورقية للوجه','Facial tissues'],
  manzil_white_cheese:['جبن أبيض','White cheese'],
  manzil_zubaidi:['سمك زبيدي','Silver pomfret'],
  manzil_zaatar:['خلطة زعتر','Za’atar blend'],
  potato_wedges:['ودجز بطاطا مجمدة','Frozen potato wedges'],
};

const aliases = {
  tomatoes:{ar:['طماطم','بندورة'],lev:['بندورة'],eg:['طماطم'],en:['tomato','fresh tomatoes']},
  potatoes:{ar:['بطاطا','بطاطس'],kw:['بطاط'],lev:['بطاطا'],eg:['بطاطس'],en:['potato']},
  cauliflower:{ar:['قرنبيط','زهرة'],kw:['قرنابيط'],lev:['زهرة','أرنبيط'],eg:['قرنبيط'],en:['cauliflower']},
  watermelon:{ar:['بطيخ أحمر','حبحب'],kw:['رقي'],lev:['جبس'],eg:['بطيخ'],en:['watermelon']},
  beetroot:{ar:['بنجر','شمندر'],kw:['شمندر'],lev:['شمندر'],eg:['بنجر'],en:['beet','beets']},
  manzil_tissues:{ar:['مناديل','محارم','كلينكس','مناديل وجه'],kw:['كلينكس'],lev:['محارم','محارم ورقية'],eg:['مناديل ورق'],en:['tissue','tissues','kleenex']},
  apple:{ar:['تفاحة'],en:['apples']}, eggplant:{ar:['باذنجان','باذنجانه'],eg:['بتنجان'],en:['aubergine']},
  cucumber:{ar:['خيار أخضر'],en:['cucumbers']}, zucchini:{ar:['كوسة'],eg:['كوسة'],en:['courgette']},
  shrimp:{ar:['جمبري','قريدس'],kw:['ربيان'],lev:['قريدس'],eg:['جمبري'],en:['prawn','prawns','shrimps']},
  manzil_coriander:{ar:['كزبرة خضراء'],kw:['كزبر'],lev:['كزبرة خضرا'],eg:['كسبرة'],en:['cilantro','fresh coriander']},
  manzil_okra:{ar:['باميا'],kw:['باميه'],en:['ladyfinger vegetable']},
  parsley:{ar:['بقدونس أخضر'],lev:['معدنوس'],en:['parsley leaves']},
  arugula:{en:['rocket','rocket leaves']}, milk:{ar:['حليب بقري'],kw:['حليب طازج'],en:['cow milk']},
  manzil_yogurt:{ar:['لبن رائب'],lev:['لبن زبادي'],eg:['زبادي'],en:['yoghurt']},
  manzil_laban:{kw:['لبن للشرب'],en:['drinking laban']},
  manzil_labneh:{ar:['لبنة مصفاة'],en:['strained yoghurt','labna']},
  manzil_samoon:{ar:['خبز صمون'],kw:['صمونة'],eg:['عيش فينو'],en:['samoun','samoon roll']},
  bread:{kw:['خبز مخبز'],eg:['عيش'],en:['loaf bread']},
  pita_bread:{ar:['خبز البيتا'],lev:['خبز لبناني'],en:['pita','arabic flatbread']},
  onion:{ar:['بصلة'],en:['onions']}, garlic:{ar:['توم'],eg:['توم'],en:['garlic cloves']},
  lemon:{ar:['حامض'],lev:['ليمون حامض'],en:['lemons']},
  butter:{ar:['زبدة حيوانية'],en:['dairy butter']},
  manzil_flour:{ar:['طحين','دقيق','طحين أبيض'],eg:['دقيق أبيض'],en:['plain flour','ap flour']},
  manzil_bulgur:{ar:['برغل'],en:['bulgur wheat']},
  cooking_oil:{ar:['زيت نباتي'],en:['vegetable oil']},
  manzil_zubaidi:{kw:['زبيدي'],en:['pomfret zubaidi']},
  manzil_hamour:{ar:['هامور'],en:['hamour','hammour']},
  manzil_deodorant:{ar:['مزيل رائحة العرق'],en:['deodorizer body']},
  manzil_garbage_bags:{ar:['أكياس قمامة','أكياس زبالة'],kw:['أكياس زبالة'],en:['bin liners','trash bags']},
  manzil_diapers:{ar:['حفاظات أطفال'],kw:['بامبرز'],eg:['حفاض أطفال'],en:['nappies','diapers']},
  m3_prunes:{ar:['قراصيا'],eg:['قراصيا'],en:['dried plums']},
  m3_dill:{ar:['شبت'],kw:['شبنت'],eg:['شبت'],en:['fresh dill']},
  m3_desert_truffles:{ar:['كمأة'],kw:['فقع','فجع'],lev:['كمأ'],en:['terfezia']},
  m3_taro:{ar:['قلقاس'],eg:['قلقاس'],en:['taro root']},
  m3_persimmon:{ar:['كاكي'],kw:['كاكا'],eg:['كاكا'],en:['persimmon fruit']},
  m3_plantain:{ar:['بلانتين'],en:['cooking banana']},
  m3_pomegranate_molasses:{ar:['دبس الرمان'],en:['pomegranate reduction']},
  m3_gauze_roll:{ar:['شاش طبي'],en:['rolled gauze']},
};
const productUnits = {
  butter:['غرام','عبوة','كغ'], cream:['عبوة','غرام','لتر'], condensed_milk:['علبة','عبوة','غرام'],
  manzil_yogurt:['عبوة','غرام','كغ'],manzil_labneh:['عبوة','غرام','كغ'], eggs:['كرتون','حبة','عبوة'],
  aspirin:['عبوة','علبة'],m3_ghee:['عبوة','غرام','كغ'],m3_margarine:['عبوة','غرام','كغ'],
  m3_powdered_milk:['عبوة','غرام','كغ'],m3_disinfectant_wipes:['عبوة','علبة'],
  m3_mirror_wipes:['عبوة','علبة'],m3_eyeglass_cleaning_wipes:['عبوة','علبة'],
  m3_baby_feeding_bottle:['حبة','عبوة'],m3_breast_pump:['حبة'],
  m3_baby_bottle_sterilizer:['حبة'],m3_bottle_warmer:['حبة'],m3_baby_bath_thermometer:['حبة'],
};
const normalize = value => normalizeSearch(value);
const titleFromKey = key => key.replace(/^manzil_/,'').replaceAll('_',' ').replace(/^./, first=>first.toUpperCase());

export async function buildCatalog() {
  const legacy = JSON.parse(await readFile(new URL('../public/catalog.json', catalogDir),'utf8'));
  const legacyByArabic = new Map(legacy.map(item=>[normalize(legacyNames[item.key]?.[0] ?? item.name),item]));
  const classifications = new Map(Object.entries(legacyGroups).flatMap(([group,keys])=>keys.split(' ').map(key=>[key,group])));
  const groups = new Map();
  const items = [];
  const linkedLegacy = new Set();
  const files = (await readdir(catalogDir)).filter(file=>file.endsWith('.types')).sort();
  for (const file of files) {
    let group;
    for (const line of (await readFile(new URL(file,catalogDir),'utf8')).split(/\r?\n/)) {
      if (!line.trim() || line.startsWith('#')) continue;
      if (line.startsWith('@')) {
        const [category, subgroup, nameAr, nameEn, units] = line.slice(1).split('|');
        const id = category + '/' + subgroup;
        if (groups.has(id) || !include[category] || !profiles[units] || !nameAr || !/^[A-Z][A-Za-z, &-]+$/.test(nameEn)) throw new Error('Invalid catalog group: '+id);
        group = { id, category, nameAr, nameEn, units };
        groups.set(id,group);
        continue;
      }
      const [stableId,nameEn,nameAr] = line.split('~');
      if (!/^m3_[a-z0-9_]+$/.test(stableId) || !nameEn || !nameAr || !group) throw new Error('Invalid catalog record: '+line);
      const match = legacyByArabic.get(normalize(nameAr));
      if (match && linkedLegacy.has(match.key)) throw new Error('Legacy product matched twice: '+match.key);
      if (match) linkedLegacy.add(match.key);
      items.push(makeItem(match?.key ?? stableId, nameAr, nameEn, group, match));
    }
  }
  for (const item of legacy) {
    if (linkedLegacy.has(item.key)) continue;
    const group = groups.get(classifications.get(item.key));
    if (!group) throw new Error('Legacy product without a category: '+item.key);
    const [nameAr,nameEn] = legacyNames[item.key] ?? [item.name,titleFromKey(item.key)];
    items.push(makeItem(item.key,nameAr,nameEn,group,item));
  }
  const categories = Object.entries(include).map(([id,[nameAr,nameEn,icon]])=>({
    id,nameAr,nameEn,icon,
    subcategories:[...groups.values()].filter(group=>group.category===id).map(group=>({
      id:group.id,nameAr:group.nameAr,nameEn:group.nameEn,units:profiles[group.units],
    })),
  }));
  const ordered = new Intl.Collator('ar-KW');
  items.sort((a,b)=>Number(Boolean(b.popularity))-Number(Boolean(a.popularity))||ordered.compare(a.nameAr,b.nameAr));
  return {version:catalogVersion,categories,items};
}

function makeItem(key, nameAr, nameEn, group, legacy) {
  const units = productUnits[key] ?? profiles[group.units];
  const product = {
    key,nameAr,nameEn,categoryId:group.category,subcategoryId:group.id,
    defaultUnit:units[0],
  };
  if (productUnits[key]) product.units = units;
  if (legacy) {
    product.legacy = { name:legacy.name, category:legacy.category };
  }
  if (aliases[key]) product.aliases = aliases[key];
  if (stapleIds.has(key)) product.popularity = 'editorial-staple';
  return product;
}
