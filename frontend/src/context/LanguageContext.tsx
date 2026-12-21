import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Language } from '../types';

const ar = {
  home: 'الرئيسية',
  skipToContent: 'تخطَّ إلى المحتوى الرئيسي',
  breadcrumbs: 'مسار التنقل',
  menu: 'المنيو',
  offers: 'العروض',
  branches: 'فروعنا',
  about: 'حكايتنا',
  contact: 'تواصل معنا',
  cart: 'السلة',
  checkout: 'إتمام الطلب',
  order: 'طلبك',
  search: 'ابحث عن طبقك المفضل...',
  searchPlaceholder: 'ابحث باسم الطبق أو المكون...',
  searchTitle: 'إيه اللي نفسك تاكله؟',
  orderNow: 'اطلب الآن',
  exploreMenu: 'استكشف المنيو',
  viewMenu: 'شوف المنيو',
  viewCart: 'عرض السلة',
  addToCart: 'أضف للسلة',
  addedToCart: 'تمت إضافة الطبق إلى السلة',
  unavailable: 'غير متاح حاليًا',
  outOfStock: 'خلص من المطبخ',
  details: 'التفاصيل',
  quantity: 'الكمية',
  close: 'إغلاق',
  all: 'الكل',
  featured: 'مختارات الحاوي',
  popular: 'الأكثر طلبًا',
  new: 'جديد',
  delivery: 'توصيل',
  pickup: 'استلام من الفرع',
  subtotal: 'المجموع الفرعي',
  deliveryFee: 'رسوم التوصيل',
  total: 'الإجمالي',
  minimumOrder: 'الحد الأدنى للطلب',
  free: 'مجاني',
  clearCart: 'إفراغ السلة',
  remove: 'حذف',
  emptyCart: 'سلتك مستنية أول طبق',
  emptyCartText: 'اختار من مشوياتنا السخنة، وإحنا نجهّزلك الباقي.',
  continueShopping: 'تصفّح المنيو',
  name: 'الاسم بالكامل',
  phone: 'رقم الموبايل',
  email: 'البريد الإلكتروني',
  address: 'العنوان بالتفصيل',
  area: 'المنطقة',
  branch: 'الفرع',
  chooseBranch: 'اختار الفرع',
  notes: 'ملاحظات للطلب',
  notesPlaceholder: 'أي تعليمات خاصة للتحضير؟',
  payment: 'طريقة الدفع',
  cash: 'كاش عند الاستلام',
  cardOnDelivery: 'كارت عند الاستلام',
  onlinePayment: 'دفع أونلاين',
  payOnline: 'ادفع أونلاين',
  redirectingPayment: 'جارٍ تحويلك لبوابة الدفع...',
  paymentStatus: 'حالة الدفع',
  paymentPending: 'بانتظار الدفع',
  paymentPaid: 'تم الدفع',
  paymentFailed: 'فشل الدفع',
  paymentRefunded: 'تم استرداد المبلغ',
  paymentPendingTitle: 'طلبك محفوظ، والدفع لسه ما اكتملش',
  paymentPendingText: 'كمّل الدفع الآمن علشان الطلب يتأكد ويبدأ التحضير.',
  paymentFailedTitle: 'الدفع ما اكتملش',
  paymentFailedText: 'طلبك محفوظ. تقدر تحاول تدفع تاني من غير ما تعيد الطلب.',
  retryPayment: 'إعادة محاولة الدفع',
  paymentError: 'تعذر بدء الدفع الآن. حاول مرة أخرى.',
  placeOrder: 'تأكيد الطلب',
  processing: 'جارٍ إرسال طلبك...',
  required: 'هذا الحقل مطلوب',
  invalidPhone: 'اكتب رقم موبايل صحيح',
  invalidEmail: 'اكتب بريد إلكتروني صحيح',
  deliveryAddressRequired: 'اكتب عنوان التوصيل والمنطقة',
  branchRequired: 'اختار فرع الاستلام',
  minOrderError: 'أضف أطباقًا للوصول للحد الأدنى',
  orderSuccess: 'طلبك وصلنا!',
  orderSuccessText: 'استلمنا طلبك، وهنبدأ تجهيزه بعد التأكيد. تقدر ترجع للصفحة دي لمتابعة حالته.',
  orderNumber: 'رقم الطلب',
  status: 'حالة الطلب',
  trackOrder: 'تتبع الطلب',
  backHome: 'العودة للرئيسية',
  noResults: 'مفيش نتائج مطابقة',
  noResultsText: 'جرّب كلمة بحث تانية أو اختار تصنيف مختلف.',
  resetFilters: 'إعادة ضبط البحث',
  sort: 'ترتيب',
  recommended: 'المقترح',
  priceLow: 'السعر: من الأقل',
  priceHigh: 'السعر: من الأعلى',
  nameSort: 'الاسم',
  categories: 'التصنيفات',
  ourStory: 'حكايتنا',
  followUs: 'تابعنا',
  quickLinks: 'روابط سريعة',
  contactInfo: 'معلومات التواصل',
  openingHours: 'مواعيد العمل',
  rights: 'كل الحقوق محفوظة',
  madeWithFire: 'متبل بمحبة، ومشوي على نار',
  loading: 'لحظة واحدة...',
  retry: 'حاول تاني',
  offlineTitle: 'عرض تجريبي',
  offlineText: 'الاتصال ضعيف دلوقتي، فبنعرض نسخة مؤقتة من المنيو. استنى ثواني وحاول تاني قبل ما تأكد طلبك.',
  whatsapp: 'تواصل واتساب',
  callUs: 'اتصل بنا',
  getDirections: 'الاتجاهات على الخريطة',
  allBranches: 'كل الفروع',
  learnMore: 'اعرف أكتر',
  calories: 'سعرة',
  minutes: 'دقيقة',
  filter: 'تصفية',
  results: 'نتيجة',
  saved: 'وفرت',
  serviceUnavailable: 'مش قادرين نوصل للمطعم دلوقتي. اتأكد من الإنترنت وحاول تاني بعد لحظات.',
  formSent: 'جهّزنا لك رسالة جاهزة، ابعتها لنا على واتساب.',
  noContact: 'بيانات التواصل لسه متسجّلاش. تقدر ترجع بعدين.',
  previous: 'السابق',
  next: 'التالي',
  menuLabel: 'فتح قائمة التنقل',
  language: 'English',
  searchOpen: 'فتح البحث',
  cartAdd: 'إضافة',
  localNote: 'ملاحظة للمطبخ',
  localNoteHint: 'ملاحظتك هتوصل للمطبخ مع الطلب.',
  offerTitle: 'عروض تسخّن الوحش',
  offerSubtitle: 'أطباق مختارة بأسعار أحلى، لفترة محدودة.',
  aboutTitle: 'من النار.. بدأت حكايتنا',
  aboutSubtitle: 'مطعم مصري أصيل، بروح معاصرة ودفء الطعم البيتي.',
  contactTitle: 'إحنا قريبين منك',
  contactSubtitle: 'سؤال، اقتراح، أو طلب خاص؟ ابعتلنا، وردّنا هيوصلك.',
  menuTitle: 'المنيو اللي يرضي كل الوحوش',
  menuSubtitle: 'مشويات على الفحم، ساندويتشات سخنة، ووجبات متكاملة.',
  branchesTitle: 'أقرب فرع ليك',
  branchesSubtitle: 'اختار مكانك، وإحنا نستناك بالنار شغالة.',
  freeDelivery: 'توصيل سريع',
  freshDaily: 'طازة كل يوم',
  charcoal: 'على الفحم',
  securePayment: 'دفع عند الاستلام',
  satisfiedCustomers: 'عميل سعيد',
  yearsExperience: 'سنوات خبرة',
  dishes: 'طبق مميز',
  branchesCount: 'فروع',
  hours: 'ساعة',
  heroEyebrow: 'مشاوي مصرية بروح عصرية',
  heroCopy: 'لحمة متبّلة صح، فحم شغّال، ولمة تفضل قاعدة. من أول لقمة لحد آخر طبق، كل حاجة متعملة بحب.',
  freshBadge: 'مطعم موزع طازة',
  fireBadge: 'مشوي على الفحم',
  ratingBadge: 'أفضل مذاق',
  bestSellersEyebrow: 'اختيارات بتتصدّر',
  bestSellersTitle: 'الأكثر طلبًا عند الحاوي',
  bestSellersText: 'الأطباق اللي مفيش زيها، جاهزة على الفحم دلوقتي.',
  promoEyebrow: 'عرض الحاوي',
  promoTitle: 'سفرة الحاوي.. جامدة أكتر مع بعض',
  promoText: 'مشاوي مشكلة، أطباق جانبية، ومشروبات. اختيار مثالي للقعدة الكبيرة من غير ما تفكر في التفاصيل.',
  promoButton: 'اكتشف العروض',
  categoriesEyebrow: 'كل اللي نفسك فيه',
  categoriesTitle: 'اختار مزاجك',
  categoriesText: 'من أول أكلات خفيفة لحد السفرة الكاملة.',
  stepsEyebrow: 'طلبك سهلة',
  stepsTitle: 'ثلاث خطوات.. وطبقك عندك',
  step1: 'اختار أطباقك',
  step1Text: 'تصفّح المنيو وضيف اللي يحبّه قلبك.',
  step2: 'أكد الطلب',
  step2Text: 'اكتب بياناتك واختار التوصيل أو الاستلام.',
  step3: 'استمتع بالطعم',
  step3Text: 'إحنا نشوي ونجهّز، وإنت استمتع بكل لقمة.',
  testimonialsEyebrow: 'كلام من القلب',
  testimonialsTitle: 'اللمة حكاية',
  branchEyebrow: 'قريب منك',
  branchTitle: 'تعال.. النار شغالة',
  branchText: 'جلسات مريحة، خدمة سريعة، ونكهة تعرفك من أول زيارة.',
  appTitle: 'جوعان؟ الحاوي أقرب مما تتخيل',
  appText: 'اطلب أونلاين، واختار استلام طلبك من الفرع أو خليه يوصل لباب بيتك.',
  contactNamePlaceholder: 'اكتب اسمك',
  contactMessagePlaceholder: 'اكتب رسالتك',
  sendWhatsapp: 'ابعث على واتساب',
  sendCall: 'اتصل بالمطعم',
  demoNote: 'بيانات تجريبية للعرض',
  available: 'متاح',
  orderSummary: 'ملخص الطلب',
  item: 'طبق',
  items: 'أطباق',
  or: 'أو',
  viewAll: 'شوف الكل',
  special: 'عرض خاص',
  menuBreadcrumb: 'قائمة الطعام',
  offersBreadcrumb: 'العروض',
  branchesBreadcrumb: 'الفروع',
  aboutBreadcrumb: 'عن الحاوي',
  contactBreadcrumb: 'تواصل معنا',
  cartBreadcrumb: 'سلة المشتريات',
  checkoutBreadcrumb: 'إتمام الطلب',
  successBreadcrumb: 'تم استلام الطلب',
  notFoundTitle: 'الصفحة دي مش موجودة',
  notFoundText: 'يمكن الرابط اتغير، أو الصفحة دي ملهاش وجود.',
  notFoundButton: 'ارجع للرئيسية',
  noOffers: 'مفيش عروض شغالة حاليًا',
  noOffersText: 'مناكبش، عروض جديدة على النار قريب.',
  previousPrice: 'قبل',
  customerNote: 'ملاحظة للطلب',
  popularSearches: 'عمليات بحث شائعة',
  select: 'اختار',
} as const;

type TranslationKey = keyof typeof ar;

const en: Record<TranslationKey, string> = {
  home: 'Home', skipToContent: 'Skip to main content', breadcrumbs: 'Breadcrumb', menu: 'Menu', offers: 'Offers', branches: 'Branches', about: 'Our story', contact: 'Contact', cart: 'Cart', checkout: 'Checkout', order: 'Your order',
  search: 'Find your favourite dish...', searchPlaceholder: 'Search by dish or ingredient...', searchTitle: 'What are you craving?', orderNow: 'Order now', exploreMenu: 'Explore menu', viewMenu: 'View menu', viewCart: 'View cart', addToCart: 'Add to cart', addedToCart: 'Added to your cart', unavailable: 'Currently unavailable', outOfStock: 'Sold out', details: 'Details', quantity: 'Quantity', close: 'Close',
  all: 'All', featured: 'Elhawy picks', popular: 'Best sellers', new: 'New', delivery: 'Delivery', pickup: 'Pickup', subtotal: 'Subtotal', deliveryFee: 'Delivery fee', total: 'Total', minimumOrder: 'Minimum order', free: 'Free', clearCart: 'Clear cart', remove: 'Remove', emptyCart: 'Your cart is waiting', emptyCartText: 'Pick something hot from our grill and we will handle the rest.', continueShopping: 'Browse menu',
  name: 'Full name', phone: 'Mobile number', email: 'Email', address: 'Full address', area: 'Area', branch: 'Branch', chooseBranch: 'Choose a branch', notes: 'Order notes', notesPlaceholder: 'Any special preparation instructions?', payment: 'Payment method', cash: 'Cash on delivery', cardOnDelivery: 'Card on delivery', onlinePayment: 'Pay online', payOnline: 'Pay online', redirectingPayment: 'Taking you to the secure payment page...', paymentStatus: 'Payment status', paymentPending: 'Awaiting payment', paymentPaid: 'Paid', paymentFailed: 'Payment failed', paymentRefunded: 'Refunded', paymentPendingTitle: 'Your order is saved, but payment is not complete', paymentPendingText: 'Complete secure payment so we can confirm your order and start preparing it.', paymentFailedTitle: 'Payment was not completed', paymentFailedText: 'Your order is saved. You can retry payment without placing it again.', retryPayment: 'Retry payment', paymentError: 'Payment could not be started. Please try again.', placeOrder: 'Place order', processing: 'Sending your order...', required: 'This field is required', invalidPhone: 'Enter a valid mobile number', invalidEmail: 'Enter a valid email address', deliveryAddressRequired: 'Enter your delivery address and area', branchRequired: 'Choose a pickup branch', minOrderError: 'Add more items to reach the minimum', orderSuccess: 'Order received!', orderSuccessText: 'We received your order and will start preparing it after confirmation. Return here to check its status.', orderNumber: 'Order number', status: 'Status', trackOrder: 'Track order', backHome: 'Back home',
  noResults: 'No matching results', noResultsText: 'Try another search or choose a different category.', resetFilters: 'Reset search', sort: 'Sort', recommended: 'Recommended', priceLow: 'Price: low to high', priceHigh: 'Price: high to low', nameSort: 'Name', categories: 'Categories', ourStory: 'Our story', followUs: 'Follow us', quickLinks: 'Quick links', contactInfo: 'Contact', openingHours: 'Opening hours', rights: 'All rights reserved', madeWithFire: 'Seasoned with love, grilled over fire', loading: 'One moment...', retry: 'Try again', offlineTitle: 'Preview data', offlineText: 'Connection is weak right now, so we are showing a temporary menu. Wait a moment and try again before ordering.', whatsapp: 'Chat on WhatsApp', callUs: 'Call us', getDirections: 'Get directions', allBranches: 'All branches', learnMore: 'Learn more', calories: 'kcal', minutes: 'min', filter: 'Filter', results: 'results', saved: 'save', serviceUnavailable: 'We cannot reach the restaurant right now. Check your connection and try again shortly.', formSent: 'Your message is ready. Send it on WhatsApp.', noContact: 'Contact details are not configured yet.', previous: 'Previous', next: 'Next', menuLabel: 'Open navigation', language: 'العربية', searchOpen: 'Open search', cartAdd: 'Add', localNote: 'Note for the kitchen', localNoteHint: 'Your note goes to the kitchen with your order.', offerTitle: 'Offers worth gathering for', offerSubtitle: 'Selected dishes, better prices, for a limited time.', aboutTitle: 'Our story started with fire', aboutSubtitle: 'An Egyptian grill with a modern soul and homely warmth.', contactTitle: 'We are close by', contactSubtitle: 'A question, idea or special order? Send it over.', menuTitle: 'A menu for every craving', menuSubtitle: 'Charcoal grills, hot sandwiches and complete meals.', branchesTitle: 'Your nearest branch', branchesSubtitle: 'Choose your spot. The grill is already on.',
  freeDelivery: 'Fast delivery', freshDaily: 'Fresh daily', charcoal: 'Charcoal grilled', securePayment: 'Pay on delivery', satisfiedCustomers: 'Happy guests', yearsExperience: 'Years of craft', dishes: 'Signature dishes', branchesCount: 'Branches', hours: 'Hours', heroEyebrow: 'Egyptian grills, modern spirit', heroCopy: 'Perfectly seasoned meat, a live fire and a table that stays full. From the first bite to the last, everything is made with care.', freshBadge: 'Fresh every day', fireBadge: 'Charcoal grilled', ratingBadge: 'Great taste', bestSellersEyebrow: 'Crowd favourites', bestSellersTitle: 'Elhawy best sellers', bestSellersText: 'The dishes everyone comes back for, fresh off the grill.', promoEyebrow: 'Elhawy offer', promoTitle: 'Better together', promoText: 'Mixed grills, sides and drinks. Perfect for a big table without the planning.', promoButton: 'Explore offers', categoriesEyebrow: 'Something for everyone', categoriesTitle: 'Pick your mood', categoriesText: 'From a quick bite to a full feast.', stepsEyebrow: 'Easy ordering', stepsTitle: 'Three steps to your table', step1: 'Choose your dishes', step1Text: 'Browse the menu and add what you love.', step2: 'Confirm', step2Text: 'Add your details and choose delivery or pickup.', step3: 'Enjoy', step3Text: 'We grill and prepare. You enjoy every bite.', testimonialsEyebrow: 'Real words', testimonialsTitle: 'Around the table', branchEyebrow: 'Near you', branchTitle: 'Come by, the fire is on', branchText: 'Comfortable seating, quick service and flavour that feels familiar.', appTitle: 'Hungry? Elhawy is closer than you think', appText: 'Order online and choose branch pickup or delivery to your door.', contactNamePlaceholder: 'Your name', contactMessagePlaceholder: 'Your message', sendWhatsapp: 'Send on WhatsApp', sendCall: 'Call the restaurant', demoNote: 'Preview data', available: 'Available', orderSummary: 'Order summary', item: 'item', items: 'items', or: 'or', viewAll: 'View all', special: 'Special offer', menuBreadcrumb: 'Menu', offersBreadcrumb: 'Offers', branchesBreadcrumb: 'Branches', aboutBreadcrumb: 'About Elhawy', contactBreadcrumb: 'Contact', cartBreadcrumb: 'Cart', checkoutBreadcrumb: 'Checkout', successBreadcrumb: 'Order received', notFoundTitle: 'Page not found', notFoundText: 'The link may have changed or this page no longer exists.', notFoundButton: 'Back home', noOffers: 'No active offers right now', noOffersText: 'New offers are coming soon.', previousPrice: 'Was', customerNote: 'Order note', popularSearches: 'Popular searches', select: 'Select',
};

interface LanguageContextValue {
  language: Language;
  dir: 'rtl' | 'ltr';
  locale: string;
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);
const STORAGE_KEY = 'elhawy-language';

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.title = language === 'ar' ? 'الحاوي | ELHAWY GRILL' : 'Elhawy Grill | الحاوي';
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }, [language]);

  const toggleLanguage = useCallback(() => setLanguage((current) => (current === 'ar' ? 'en' : 'ar')), []);
  const value = useMemo<LanguageContextValue>(
    () => ({ language, dir: language === 'ar' ? 'rtl' : 'ltr', locale: language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', setLanguage, toggleLanguage, t: (key) => (language === 'ar' ? ar[key] : en[key]) }),
    [language, toggleLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used inside LanguageProvider');
  return context;
};
