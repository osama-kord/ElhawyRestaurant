import type { Branch, Category, Product, Settings } from '../types';

export const demoSettings: Settings = {
  id: -1,
  name: 'مطعم الحاوي',
  tagline: 'نكهة النار وضيافة البيت',
  phone: '',
  whatsapp: '',
  address: 'القاهرة، مصر — عنوان وبيانات تواصل تجريبية',
  opening_hours: { daily: '12:00 م – 2:00 ص', friday: '12:00 م – 3:00 ص', note: 'مواعيد تجريبية' },
  delivery_fee: 35,
  minimum_order: 150,
  currency: 'EGP',
};

export const demoCategories: Category[] = [
  { id: -1, name: 'المشويات', slug: 'grills', description: 'قطع مختارة على الفحم', image: '/images/category-grills.webp', icon: 'flame', order: 1, is_active: true },
  { id: -2, name: 'الساندويتشات', slug: 'sandwiches', description: 'خبز طازج وحشو سخن', image: '/images/category-sandwiches.webp', icon: 'sandwich', order: 2, is_active: true },
  { id: -3, name: 'الوجبات', slug: 'meals', description: 'سفرة حاوي متكاملة', image: '/images/category-meals.webp', icon: 'utensils', order: 3, is_active: true },
  { id: -4, name: 'الفطائر', slug: 'pies', description: 'عجين رقيق وحشوات غنية', image: '/images/category-pies.webp', icon: 'pizza', order: 4, is_active: true },
  { id: -5, name: 'الأطباق الجانبية', slug: 'sides', description: 'لمسات تكمل طبقك', image: '/images/category-sides.webp', icon: 'salad', order: 5, is_active: true },
  { id: -6, name: 'المشروبات', slug: 'drinks', description: 'انتعاش بارد لكل وجبة', image: '/images/category-drinks.webp', icon: 'cup', order: 6, is_active: true },
];

export const demoProducts: Product[] = [
  { id: -101, category: -1, category_name: 'المشويات', name: 'كebab حاوي', slug: 'kebab', description: 'لحم بقري متبّل على الفحم مع سلطة وخبز بلدي', long_description: 'قطع لحم بقري طرية، متبلة بخلطة الحاوي الخاصة، مشوية على الفحم وتُقدّم مع الخبز البلدي والسلطة الطازجة.', price: 285, old_price: 325, image: '/images/kebab.webp', is_featured: true, is_popular: true, is_available: true, preparation_minutes: 20, calories: 620, tags: ['الأكثر طلبًا', 'على الفحم'], order: 1 },
  { id: -102, category: -1, category_name: 'المشويات', name: 'شيش طاووق', slug: 'shish-tawook', description: 'صدور دجاج متبلة بالزعادي والليمون مع الثومية', long_description: 'مكعبات صدور دجاج متبلة باللبن والليمون والزعادي، مشوية حتى الذهبي وتقدّم مع صوص الثومية.', price: 235, old_price: null, image: '/images/shish-tawook.webp', is_featured: true, is_popular: true, is_available: true, preparation_minutes: 18, calories: 480, tags: ['دجاج', 'خفيف'], order: 2 },
  { id: -103, category: -1, category_name: 'المشويات', name: 'ريش ضاني', slug: 'lamb-chops', description: 'ريش ضاني متبلة بالأعشاب ومشوية على الفحم', long_description: 'ريش ضاني مختارة بعناية، متبلة بالأعشاب العطرية ومشوية ببطء على الفحم لعطر دخاني مميز.', price: 420, old_price: 475, image: '/images/lamb-chops.webp', is_featured: true, is_popular: false, is_available: true, preparation_minutes: 25, calories: 710, tags: ['ضاني', 'اختيار الشيف'], order: 3 },
  { id: -104, category: -2, category_name: 'الساندويتشات', name: 'ساندويتش كebab', slug: 'kebab-sandwich', description: 'كebab سخن في خبز طري مع صوص الحاوي', long_description: 'شرائح كebab ساخنة مع بصل وطماطم وبقدونس، ملفوفة في خبز طري مع صوص الحاوي الخاص.', price: 145, old_price: null, image: '/images/kebab-sandwich.webp', is_featured: false, is_popular: true, is_available: true, preparation_minutes: 12, calories: 540, tags: ['ساندويتش'], order: 4 },
  { id: -105, category: -3, category_name: 'الوجبات', name: 'فراخ مشوية', slug: 'grilled-chicken', description: 'نصف فراخة متبلة مع الأرز والسلطة', long_description: 'نصف فراخة مشوي بتتبيلة الأعشاب والليمون، يقدّم مع أرز أبيض مفلفل وسلطة طازجة.', price: 260, old_price: 295, image: '/images/grilled-chicken.webp', is_featured: true, is_popular: true, is_available: true, preparation_minutes: 22, calories: 680, tags: ['وجبة كاملة'], order: 5 },
  { id: -106, category: -4, category_name: 'الفطائر', name: 'فطيرة اللحم', slug: 'meat-pie', description: 'عجين مقرمش محشو لحم متبّل وجبنة', long_description: 'فطيرة بعجين رقيق ومقرمش، محشوة بلحم بقري متبل وجبنة ذائبة، مخبوزة حتى الذهبي.', price: 95, old_price: null, image: '/images/meat-pie.webp', is_featured: false, is_popular: false, is_available: true, preparation_minutes: 15, calories: 390, tags: ['جبنة'], order: 6 },
  { id: -107, category: -3, category_name: 'الوجبات', name: 'كفتة مع الأرز', slug: 'kofta-rice', description: 'كفتة مشوية مع أرز متبّل وصلصة طماطم', long_description: 'أسياخ كفتة لحم متبلة بالبقدونس والبصل، مشوية على الفحم وتقدّم مع أرز متبل وصلصة طماطم.', price: 225, old_price: null, image: '/images/kofta-rice.webp', is_featured: false, is_popular: true, is_available: true, preparation_minutes: 20, calories: 590, tags: ['كفتة'], order: 7 },
  { id: -108, category: -5, category_name: 'الأطباق الجانبية', name: 'أرز أبيض', slug: 'rice', description: 'أرز طويل الحبة بزبدة وزعفران', long_description: 'أرز أبيض طويل الحبة مطهو بعناية مع الزبدة والزعفران، إضافة مثالية لأي طبق مشوي.', price: 45, old_price: null, image: '/images/rice.webp', is_featured: false, is_popular: false, is_available: true, preparation_minutes: 8, calories: 210, tags: ['نباتي'], order: 8 },
  { id: -109, category: -5, category_name: 'الأطباق الجانبية', name: 'سلطة طحينة', slug: 'tahini-salad', description: 'خضروات طازجة مع صوص طحينة بالليمون', long_description: 'خضروات موسمية مقرمشة مع صوص طحينة كريمي بالليمون والثوم، منعش ومتوازن.', price: 65, old_price: null, image: '/images/tahini-salad.webp', is_featured: false, is_popular: true, is_available: true, preparation_minutes: 7, calories: 180, tags: ['نباتي', 'طازج'], order: 9 },
  { id: -110, category: -6, category_name: 'المشروبات', name: 'كولا باردة', slug: 'cola', description: 'مشروب غازي بارد ٣٣٠ مل', long_description: 'كولا باردة تقدّم مع وجبتك لانتعاش مثالي.', price: 30, old_price: null, image: '/images/cola.webp', is_featured: false, is_popular: false, is_available: true, preparation_minutes: 2, calories: 140, tags: ['بارد'], order: 10 },
];

export const demoBranches: Branch[] = [
  { id: -1, name: 'فرع التجمع الخامس', slug: 'tagamoa', address: 'التجمع الخامس، القاهرة الجديدة', phone: '', map_url: 'https://www.google.com/maps/search/?api=1&query=El+Tagamoa+Cairo', latitude: '30.0275', longitude: '31.4910', opening_hours: 'يوميًا ١٢ ظهرًا — ٢ صباحًا', image: '/images/story-grill.webp', is_active: true, order: 1 },
  { id: -2, name: 'فرع مدينة نصر', slug: 'nasr-city', address: 'عباس العقاد، مدينة نصر، القاهرة', phone: '', map_url: 'https://www.google.com/maps/search/?api=1&query=Abbas+El+Akkad+Cairo', latitude: '30.0720', longitude: '31.3390', opening_hours: 'يوميًا ١٢ ظهرًا — ٢ صباحًا', image: '/images/hero-grill.webp', is_active: true, order: 2 },
  { id: -3, name: 'فرع الشيخ زايد', slug: 'zayed', address: 'الشيخ زايد، الجيزة', phone: '', map_url: 'https://www.google.com/maps/search/?api=1&query=Sheikh+Zayed+Egypt', latitude: '30.0190', longitude: '30.9660', opening_hours: 'يوميًا ١٢ ظهرًا — ٢ صباحًا', image: '/images/offer-feast.webp', is_active: true, order: 3 },
];
