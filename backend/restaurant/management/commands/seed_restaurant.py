from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from restaurant.models import (
    Branch,
    Category,
    DeliveryZone,
    Product,
    ProductOption,
    ProductOptionGroup,
    RestaurantSettings,
)


CATEGORIES = [
    {"name": "المشويات", "slug": "grills", "description": "مشويات طازجة على الفحم بتوابل الحاوي.", "icon": "flame", "order": 1},
    {"name": "السندوتشات", "slug": "sandwiches", "description": "سندوتشات مشوية وخبز طازج وصلصات مميزة.", "icon": "sandwich", "order": 2},
    {"name": "الوجبات", "slug": "meals", "description": "وجبات متكاملة للعشاء والعزائم.", "icon": "meal", "order": 3},
    {"name": "الفطائر", "slug": "pies", "description": "فطائر فرن بحشوات أصلية تُحضّر عند الطلب.", "icon": "pie", "order": 4},
    {"name": "الأطباق الجانبية", "slug": "sides", "description": "أطباق وسلطات ترافق المشاوي والوجبات.", "icon": "salad", "order": 5},
    {"name": "المشروبات", "slug": "drinks", "description": "مشروبات باردة وساخنة تقدّم مع وجبتك.", "icon": "drink", "order": 6},
]

PRODUCTS = [
    {"name": "كباب مشوي", "slug": "kebab-mashwi", "category": "grills", "description": "كباب لحم بقري متبّل يُشوى على الفحم.", "long_description": "قطع لحم بقري متوسطة الدهن متبلة بالبصل والبهارات، تُشوى على الفحم وتُقدّم مع الخبز والطحينة.", "price": "190.00", "old_price": None, "is_featured": True, "is_popular": True, "preparation_minutes": 25, "calories": 620, "tags": ["كباب", "لحم", "مشويات"], "order": 1},
    {"name": "شيش طاووق", "slug": "shish-tawook", "category": "grills", "description": "أسياخ دجاج بالزبادي والليمون.", "long_description": "مكعبات دجاج متبلة بالزبادي والليمون والثوم، مشوية على الفحم مع الخضار والثومية.", "price": "165.00", "old_price": None, "is_featured": True, "is_popular": True, "preparation_minutes": 22, "calories": 480, "tags": ["طاووق", "دجاج", "مشويات"], "order": 2},
    {"name": "ريش ضاني", "slug": "rayesh-dag", "category": "grills", "description": "ريش ضاني طرية بتوابل الحاوي.", "long_description": "ريش ضاني متبلة بإبرة الراعي والكمون والفلفل، تُشوى ببطء للحفاظ على عصارتها.", "price": "390.00", "old_price": None, "is_featured": True, "is_popular": False, "preparation_minutes": 35, "calories": 850, "tags": ["ريش", "ضاني", "مشويات"], "order": 3},
    {"name": "كفتة مشوية", "slug": "kofta-mashwiya", "category": "grills", "description": "كفتة لحم مع بقدونس وبصل.", "long_description": "كفتة لحم بقري مفروم مع بقدونس وبصل وتوابل، مشوية على الفحم وتقدّم مع سلطة الطحينة.", "price": "140.00", "old_price": "150.00", "is_featured": False, "is_popular": True, "preparation_minutes": 20, "calories": 540, "tags": ["كفتة", "لحم", "مشويات"], "order": 4},
    {"name": "ساندوتش كباب", "slug": "kebab-sandwich", "category": "sandwiches", "description": "كباب مشوي في خبز بالطحينة.", "long_description": "خبز دافئ محمص، كباب بقري مشوي، طحينة وطماطم وبقدونس مع مخلل خفيف.", "price": "95.00", "old_price": None, "is_featured": False, "is_popular": True, "preparation_minutes": 12, "calories": 520, "tags": ["ساندوتش", "كباب", "غداء"], "order": 1},
    {"name": "ساندوتش شيش طاووق", "slug": "tawook-sandwich", "category": "sandwiches", "description": "طاووق مشوي مع ثومية وبطاطس.", "long_description": "شيش طاووق متبلة ومشوية داخل خبز طازج مع ثومية وبطاطس ذهبية.", "price": "90.00", "old_price": "100.00", "is_featured": True, "is_popular": True, "preparation_minutes": 12, "calories": 490, "tags": ["ساندوتش", "طاووق", "دجاج"], "order": 2},
    {"name": "نصف فرخة متبلة", "slug": "half-marinated-chicken", "category": "meals", "description": "نصف فرخة متبلة ومشوية مع الأرز.", "long_description": "نصف فرخة متبلة بالثوم والليمون، مشوية على الفحم وتقدّم مع أرز بالشعيرية وسلطة.", "price": "145.00", "old_price": None, "is_featured": True, "is_popular": True, "preparation_minutes": 30, "calories": 780, "tags": ["فرخة", "وجبة", "دجاج"], "order": 1},
    {"name": "وجبة مشاوي مشكلة", "slug": "mixed-grill-plate", "category": "meals", "description": "تشكيلة مشاوي لشخصين مع الأطباق الجانبية.", "long_description": "كباب وكفتة وشيش طاووق وريش مع أرز بالشعيرية وطحينة وسلطة طازجة.", "price": "285.00", "old_price": "320.00", "is_featured": True, "is_popular": True, "preparation_minutes": 35, "calories": 1250, "tags": ["مشاوي", "وجبة", "لشخصين"], "order": 2},
    {"name": "فرخة مشوية بالثوم", "slug": "garlic-roast-chicken", "category": "meals", "description": "فرخة كاملة بالثوم والبهارات.", "long_description": "فرخة كاملة متبلة بالثوم والليمون والأعشاب، مشوية في الفرن مع بطاطس بالفرن.", "price": "160.00", "old_price": None, "is_featured": False, "is_popular": False, "preparation_minutes": 40, "calories": 1050, "tags": ["فرخة", "ثوم", "فرن"], "order": 3},
    {"name": "فطيرة مشيش لحمة", "slug": "mishy-meat-pie", "category": "pies", "description": "عجينة رقيقة بحشوة لحمة ومشيس.", "long_description": "فطيرة فرن محشوة بلحمة بقري متبلة وجبنة مشيس، تُخبز حتى يصبح سطحها ذهبيًا.", "price": "85.00", "old_price": None, "is_featured": True, "is_popular": True, "preparation_minutes": 18, "calories": 430, "tags": ["فطيرة", "مشيس", "لحمة"], "order": 1},
    {"name": "فطيرة جبنة وأعشاب", "slug": "cheese-herb-pie", "category": "pies", "description": "فطيرة جبنة ذائبة بأعشاب عطرية.", "long_description": "عجين فرن هش بحشوة جبنة موتزاريلا وشيدر مع بقدونس ونعناع مجفف.", "price": "75.00", "old_price": None, "is_featured": False, "is_popular": False, "preparation_minutes": 18, "calories": 390, "tags": ["فطيرة", "جبنة", "أعشاب"], "order": 2},
    {"name": "أرز بالشعيرية", "slug": "vermicelli-rice", "category": "sides", "description": "أرز مصري محمّص بالشعيرية.", "long_description": "أرز قصير الحبة محمّس مع شعيرية ذهبية ومرق خفيف، طبق جانبي لكل المشاوي.", "price": "45.00", "old_price": None, "is_featured": False, "is_popular": True, "preparation_minutes": 10, "calories": 310, "tags": ["أرز", "شعيرية", "جانبي"], "order": 1},
    {"name": "سلطة طحينة", "slug": "tahini-salad", "category": "sides", "description": "خضروات طازجة بصوص طحينة وليمون.", "long_description": "خس وطماطم وخيار وفجل مع صوص طحينة بالليمون والثوم، تُحضّر طازجة.", "price": "45.00", "old_price": None, "is_featured": False, "is_popular": True, "preparation_minutes": 8, "calories": 180, "tags": ["سلطة", "طحينة", "طازج"], "order": 2},
    {"name": "مشروب غازي", "slug": "soft-drink", "category": "drinks", "description": "مشروب غازي بارد حسب المتوفر.", "long_description": "عبوة مشروب غازي باردة تقدم مع الوجبة، والنوع حسب توفر الفرع.", "price": "45.00", "old_price": None, "is_featured": False, "is_popular": True, "preparation_minutes": 2, "calories": 140, "tags": ["غازي", "بارد", "مشروب"], "order": 1},
    {"name": "عصير برتقال طازج", "slug": "fresh-orange-juice", "category": "drinks", "description": "برتقال طازج يُعصر عند الطلب.", "long_description": "عصير برتقال طبيعي بدون سكر مضاف، يحضّر عند الطلب من ثمار طازجة.", "price": "60.00", "old_price": None, "is_featured": True, "is_popular": False, "preparation_minutes": 5, "calories": 120, "tags": ["برتقال", "طازج", "عصير"], "order": 2},
    {"name": "شاي بالنعناع", "slug": "mint-tea", "category": "drinks", "description": "شاي ساخن بنعناع طازج.", "long_description": "شاي أسود مع نعناع طازج، يحضّر ساخنًا ويقدّم في كوب مناسب.", "price": "45.00", "old_price": None, "is_featured": False, "is_popular": False, "preparation_minutes": 5, "calories": 45, "tags": ["شاي", "نعناع", "ساخن"], "order": 3},
]

BRANCHES = [
    {"name": "الحاوي مدينة نصر", "slug": "nasr-city", "address": "شارع عباس العقاد، مدينة نصر، القاهرة — بيانات تجريبية", "phone": "01000000000", "latitude": "30.056100", "longitude": "31.330000", "order": 1},
    {"name": "الحاوي سموحة", "slug": "smouha", "address": "شارع فوزي معاذ، سموحة، الإسكندرية — بيانات تجريبية", "phone": "01000000000", "latitude": "31.215600", "longitude": "29.945700", "order": 2},
    {"name": "الحاوي الشيخ زايد", "slug": "sheikh-zayed", "address": "الحي الأول، الشيخ زايد، الجيزة — بيانات تجريبية", "phone": "01000000000", "latitude": "30.044400", "longitude": "31.001000", "order": 3},
]


# Sample choices, only added when the product has none (never overwrites staff edits).
OPTION_GROUPS = {
    "kebab-mashwi": [
        {"name": "الحجم", "min_select": 1, "max_select": 1, "options": [("ربع كيلو", "0"), ("نص كيلو", "170"), ("كيلو", "520")]},
        {"name": "إضافات", "min_select": 0, "max_select": 3, "options": [("عيش زيادة", "10"), ("طحينة زيادة", "15"), ("ثومية", "15")]},
    ],
    "kofta-mashwiya": [
        {"name": "الحجم", "min_select": 1, "max_select": 1, "options": [("ربع كيلو", "0"), ("نص كيلو", "130"), ("كيلو", "390")]},
    ],
    "half-marinated-chicken": [
        {"name": "التتبيلة", "min_select": 1, "max_select": 1, "options": [("ثوم وليمون", "0"), ("حار", "0"), ("مشوي سادة", "0")]},
        {"name": "الطبق الجانبي", "min_select": 0, "max_select": 2, "options": [("أرز بالشعيرية", "20"), ("بطاطس", "25"), ("سلطة طحينة", "20")]},
    ],
    "kebab-sandwich": [
        {"name": "الخبز", "min_select": 1, "max_select": 1, "options": [("عيش بلدي", "0"), ("عيش فينو", "5")]},
        {"name": "بدون", "min_select": 0, "max_select": 3, "options": [("بدون بصل", "0"), ("بدون طماطم", "0"), ("بدون مخلل", "0")]},
    ],
    "soft-drink": [
        {"name": "النوع", "min_select": 1, "max_select": 1, "options": [("كولا", "0"), ("سفن أب", "0"), ("ميرندا", "0")]},
    ],
}

ZONES = [
    {"name": "مدينة نصر", "fee": "25.00", "extra_minutes": 0, "order": 1},
    {"name": "مصر الجديدة", "fee": "35.00", "extra_minutes": 10, "order": 2},
    {"name": "التجمع الخامس", "fee": "55.00", "minimum_order": "250.00", "extra_minutes": 20, "order": 3},
]


class Command(BaseCommand):
    help = "إنشاء أو تحديث محتوى مطعم الحاوي الأصلي بشكل آمن للتكرار."

    def add_arguments(self, parser):
        parser.add_argument(
            "--if-empty", action="store_true",
            help="لا تفعل شيئًا إذا كان المنيو يحتوي على أصناف بالفعل (آمن للتشغيل مع كل نشر).",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        if options.get("if_empty") and Product.objects.exists():
            self.stdout.write("المنيو فيه بيانات بالفعل؛ لم يتم تعديل أي شيء.")
            return
        counts = {"settings": 0, "categories": 0, "products": 0, "branches": 0}
        _, created = RestaurantSettings.objects.update_or_create(
            pk=1,
            defaults={
                "name": "مطعم الحاوي",
                "tagline": "نكهة النار وضيافة البيت",
                "phone": "01000000000",
                "whatsapp": "01000000000",
                "address": "القاهرة، مصر — عنوان وبيانات تواصل تجريبية",
                "opening_hours": {
                    "daily": "12:00 م – 2:00 ص",
                    "friday": "12:00 م – 3:00 ص",
                    "note": "مواعيد تجريبية",
                },
                "delivery_fee": Decimal("35.00"),
                "minimum_order": Decimal("150.00"),
                "currency": "EGP",
            },
        )
        counts["settings"] = int(created)

        categories = {}
        for data in CATEGORIES:
            category, created = Category.objects.update_or_create(
                slug=data["slug"],
                defaults={
                    "name": data["name"],
                    "description": data["description"],
                    "icon": data["icon"],
                    "order": data["order"],
                    "is_active": True,
                    "image": f"categories/{data['slug']}.webp",
                },
            )
            categories[category.slug] = category
            counts["categories"] += int(created)

        for data in PRODUCTS:
            defaults = dict(data)
            category_slug = defaults.pop("category")
            defaults.update({
                "category": categories[category_slug],
                "price": Decimal(defaults["price"]),
                "old_price": Decimal(defaults["old_price"]) if defaults["old_price"] else None,
                "image": f"products/{data['slug']}.webp",
                "is_active": True,
                "is_available": True,
            })
            _, created = Product.objects.update_or_create(
                slug=data["slug"], defaults=defaults
            )
            counts["products"] += int(created)

        for data in BRANCHES:
            defaults = dict(data)
            defaults.update({
                "map_url": (
                    "https://www.google.com/maps/search/?api=1&query="
                    f"{data['latitude']},{data['longitude']}"
                ),
                "opening_hours": {
                    "daily": "12:00 م – 2:00 ص",
                    "note": "مواعيد وبيانات تجريبية",
                },
                "image": f"branches/{data['slug']}.webp",
                "is_active": True,
            })
            _, created = Branch.objects.update_or_create(
                slug=data["slug"], defaults=defaults
            )
            counts["branches"] += int(created)

        for slug, groups in OPTION_GROUPS.items():
            product = Product.objects.filter(slug=slug).first()
            if product is None or product.option_groups.exists():
                continue
            for index, group_data in enumerate(groups, start=1):
                group = ProductOptionGroup.objects.create(
                    product=product, name=group_data["name"], order=index,
                    min_select=group_data["min_select"], max_select=group_data["max_select"],
                )
                for position, (name, delta) in enumerate(group_data["options"], start=1):
                    ProductOption.objects.create(
                        group=group, name=name, price_delta=Decimal(delta), order=position
                    )

        if not DeliveryZone.objects.exists():
            for data in ZONES:
                DeliveryZone.objects.create(
                    name=data["name"], fee=Decimal(data["fee"]), order=data["order"],
                    extra_minutes=data["extra_minutes"],
                    minimum_order=Decimal(data["minimum_order"]) if data.get("minimum_order") else None,
                )

        self.stdout.write(self.style.SUCCESS(
            "تم تجهيز محتوى الحاوي: "
            f"{counts['settings']} إعدادات جديدة، "
            f"{counts['categories']} أقسام جديدة، "
            f"{counts['products']} أصناف جديدة، "
            f"{counts['branches']} فروع جديدة. "
            "الإجمالي الحالي: 1 إعدادات، 6 أقسام، 16 صنفًا، 3 فروع."
        ))
        self.stdout.write(
            "ملاحظة: الصور الحالية صور تجريبية مرخّصة؛ استبدلها بصور العميل الأصلية قبل النشر."
        )
