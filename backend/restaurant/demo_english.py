"""English copies of the demo content (seed_restaurant and prepare_demo).

Keyed by the Arabic text, so the same table fills new demo rows and rows that already
exist on a server (``manage.py fill_english``). Text the owner wrote himself is not here,
so it is left for him to translate from the dashboard.
"""
from __future__ import annotations

TEXT = {
    # restaurant settings
    "مطعم الحاوي": "Elhawy Grill",
    "نكهة النار وضيافة البيت": "The taste of fire, the warmth of home",
    "شارع عباس العقاد، مدينة نصر، القاهرة": "Abbas El Akkad St., Nasr City, Cairo",
    # categories
    "المشويات": "Grills",
    "مشويات طازجة على الفحم بتوابل الحاوي.": "Fresh charcoal grills with Elhawy spices.",
    "السندوتشات": "Sandwiches",
    "سندوتشات مشوية وخبز طازج وصلصات مميزة.": "Grilled sandwiches, fresh bread and signature sauces.",
    "الوجبات": "Meals",
    "وجبات متكاملة للعشاء والعزائم.": "Complete meals for dinner and gatherings.",
    "الفطائر": "Pies",
    "فطائر فرن بحشوات أصلية تُحضّر عند الطلب.": "Oven-baked pies with classic fillings, made to order.",
    "الأطباق الجانبية": "Sides",
    "أطباق وسلطات ترافق المشاوي والوجبات.": "Dishes and salads to go with grills and meals.",
    "المشروبات": "Drinks",
    "مشروبات باردة وساخنة تقدّم مع وجبتك.": "Cold and hot drinks to go with your meal.",
    # products
    "كباب مشوي": "Grilled kebab",
    "كباب لحم بقري متبّل يُشوى على الفحم.": "Marinated beef kebab grilled over charcoal.",
    "قطع لحم بقري متوسطة الدهن متبلة بالبصل والبهارات، تُشوى على الفحم وتُقدّم مع الخبز والطحينة.":
        "Medium-fat beef cuts marinated with onion and spices, grilled over charcoal and served with bread and tahini.",
    "شيش طاووق": "Shish tawook",
    "أسياخ دجاج بالزبادي والليمون.": "Chicken skewers with yogurt and lemon.",
    "مكعبات دجاج متبلة بالزبادي والليمون والثوم، مشوية على الفحم مع الخضار والثومية.":
        "Chicken cubes marinated in yogurt, lemon and garlic, grilled over charcoal with vegetables and garlic sauce.",
    "ريش ضاني": "Lamb chops",
    "ريش ضاني طرية بتوابل الحاوي.": "Tender lamb chops with Elhawy spices.",
    "ريش ضاني متبلة بإبرة الراعي والكمون والفلفل، تُشوى ببطء للحفاظ على عصارتها.":
        "Lamb chops seasoned with rosemary, cumin and pepper, grilled slowly to keep them juicy.",
    "كفتة مشوية": "Grilled kofta",
    "كفتة لحم مع بقدونس وبصل.": "Beef kofta with parsley and onion.",
    "كفتة لحم بقري مفروم مع بقدونس وبصل وتوابل، مشوية على الفحم وتقدّم مع سلطة الطحينة.":
        "Minced beef kofta with parsley, onion and spices, grilled over charcoal and served with tahini salad.",
    "ساندوتش كباب": "Kebab sandwich",
    "كباب مشوي في خبز بالطحينة.": "Grilled kebab in bread with tahini.",
    "خبز دافئ محمص، كباب بقري مشوي، طحينة وطماطم وبقدونس مع مخلل خفيف.":
        "Warm toasted bread, grilled beef kebab, tahini, tomato and parsley with light pickles.",
    "ساندوتش شيش طاووق": "Shish tawook sandwich",
    "طاووق مشوي مع ثومية وبطاطس.": "Grilled tawook with garlic sauce and fries.",
    "شيش طاووق متبلة ومشوية داخل خبز طازج مع ثومية وبطاطس ذهبية.":
        "Marinated grilled shish tawook in fresh bread with garlic sauce and golden fries.",
    "نصف فرخة متبلة": "Marinated half chicken",
    "نصف فرخة متبلة ومشوية مع الأرز.": "Marinated grilled half chicken with rice.",
    "نصف فرخة متبلة بالثوم والليمون، مشوية على الفحم وتقدّم مع أرز بالشعيرية وسلطة.":
        "Half a chicken marinated in garlic and lemon, grilled over charcoal and served with vermicelli rice and salad.",
    "وجبة مشاوي مشكلة": "Mixed grill platter",
    "تشكيلة مشاوي لشخصين مع الأطباق الجانبية.": "A mixed grill for two with sides.",
    "كباب وكفتة وشيش طاووق وريش مع أرز بالشعيرية وطحينة وسلطة طازجة.":
        "Kebab, kofta, shish tawook and chops with vermicelli rice, tahini and fresh salad.",
    "فرخة مشوية بالثوم": "Garlic roast chicken",
    "فرخة كاملة بالثوم والبهارات.": "A whole chicken with garlic and spices.",
    "فرخة كاملة متبلة بالثوم والليمون والأعشاب، مشوية في الفرن مع بطاطس بالفرن.":
        "A whole chicken marinated in garlic, lemon and herbs, roasted in the oven with roast potatoes.",
    "فطيرة مشيش لحمة": "Meat and cheese pie",
    "عجينة رقيقة بحشوة لحمة ومشيس.": "Thin dough filled with meat and cheese.",
    "فطيرة فرن محشوة بلحمة بقري متبلة وجبنة مشيس، تُخبز حتى يصبح سطحها ذهبيًا.":
        "An oven pie filled with seasoned beef and cheese, baked until golden.",
    "فطيرة جبنة وأعشاب": "Cheese and herb pie",
    "فطيرة جبنة ذائبة بأعشاب عطرية.": "A pie of melted cheese with fragrant herbs.",
    "عجين فرن هش بحشوة جبنة موتزاريلا وشيدر مع بقدونس ونعناع مجفف.":
        "Flaky oven dough filled with mozzarella and cheddar, parsley and dried mint.",
    "أرز بالشعيرية": "Vermicelli rice",
    "أرز مصري محمّص بالشعيرية.": "Egyptian rice toasted with vermicelli.",
    "أرز قصير الحبة محمّس مع شعيرية ذهبية ومرق خفيف، طبق جانبي لكل المشاوي.":
        "Short-grain rice toasted with golden vermicelli and light broth, a side for every grill.",
    "سلطة طحينة": "Tahini salad",
    "خضروات طازجة بصوص طحينة وليمون.": "Fresh vegetables with tahini and lemon dressing.",
    "خس وطماطم وخيار وفجل مع صوص طحينة بالليمون والثوم، تُحضّر طازجة.":
        "Lettuce, tomato, cucumber and radish with lemon-garlic tahini, made fresh.",
    "مشروب غازي": "Soft drink",
    "مشروب غازي بارد حسب المتوفر.": "A cold soft drink, depending on what's in stock.",
    "عبوة مشروب غازي باردة تقدم مع الوجبة، والنوع حسب توفر الفرع.":
        "A cold can of soda served with your meal; the flavour depends on the branch.",
    "عصير برتقال طازج": "Fresh orange juice",
    "برتقال طازج يُعصر عند الطلب.": "Fresh oranges squeezed to order.",
    "عصير برتقال طبيعي بدون سكر مضاف، يحضّر عند الطلب من ثمار طازجة.":
        "Natural orange juice with no added sugar, squeezed to order from fresh fruit.",
    "شاي بالنعناع": "Mint tea",
    "شاي ساخن بنعناع طازج.": "Hot tea with fresh mint.",
    "شاي أسود مع نعناع طازج، يحضّر ساخنًا ويقدّم في كوب مناسب.":
        "Black tea with fresh mint, brewed hot and served in a proper cup.",
    # tags
    "كباب": "kebab", "لحم": "beef", "مشويات": "grills", "طاووق": "tawook", "دجاج": "chicken",
    "ريش": "chops", "ضاني": "lamb", "كفتة": "kofta", "ساندوتش": "sandwich", "غداء": "lunch",
    "فرخة": "chicken", "وجبة": "meal", "مشاوي": "grills", "لشخصين": "for two", "ثوم": "garlic",
    "فرن": "oven", "فطيرة": "pie", "مشيس": "cheese", "لحمة": "meat", "جبنة": "cheese",
    "أعشاب": "herbs", "أرز": "rice", "شعيرية": "vermicelli", "جانبي": "side", "سلطة": "salad",
    "طحينة": "tahini", "طازج": "fresh", "غازي": "soda", "بارد": "cold", "مشروب": "drink",
    "برتقال": "orange", "عصير": "juice", "شاي": "tea", "نعناع": "mint", "ساخن": "hot",
    # option groups and options
    "الحجم": "Size", "ربع كيلو": "Quarter kilo", "نص كيلو": "Half kilo", "كيلو": "One kilo",
    "إضافات": "Extras", "عيش زيادة": "Extra bread", "طحينة زيادة": "Extra tahini", "ثومية": "Garlic sauce",
    "التتبيلة": "Marinade", "ثوم وليمون": "Garlic and lemon", "حار": "Spicy", "مشوي سادة": "Plain grilled",
    "الطبق الجانبي": "Side dish", "بطاطس": "Fries",
    "الخبز": "Bread", "عيش بلدي": "Baladi bread", "عيش فينو": "Fino bread",
    "بدون": "Without", "بدون بصل": "No onion", "بدون طماطم": "No tomato", "بدون مخلل": "No pickles",
    "النوع": "Flavour", "كولا": "Cola", "سفن أب": "7UP", "ميرندا": "Mirinda",
    # branches
    "الحاوي مدينة نصر": "Elhawy Nasr City",
    "الحاوي سموحة": "Elhawy Smouha",
    "شارع فوزي معاذ، سموحة، الإسكندرية": "Fawzy Moaz St., Smouha, Alexandria",
    "الحاوي الشيخ زايد": "Elhawy Sheikh Zayed",
    "الحي الأول، الشيخ زايد، الجيزة": "First District, Sheikh Zayed, Giza",
    # delivery zones
    "مدينة نصر": "Nasr City", "مصر الجديدة": "Heliopolis", "التجمع الخامس": "Fifth Settlement",
    # coupons
    "خصم 10% على طلبك (لحد 50 جنيه)": "10% off your order (up to EGP 50)",
    "25 جنيه خصم على الطلبات فوق 200 جنيه": "EGP 25 off orders over EGP 200",
}


def english(text: str) -> str:
    return TEXT.get((text or "").strip(), "")


def english_tags(tags) -> list[str]:
    return list(dict.fromkeys(english(tag) for tag in tags or [] if english(tag)))


# model -> {english field: arabic source field}
FIELDS = {
    "RestaurantSettings": {"name_en": "name", "tagline_en": "tagline", "address_en": "address"},
    "Category": {"name_en": "name", "description_en": "description"},
    "Product": {"name_en": "name", "description_en": "description", "long_description_en": "long_description"},
    "Branch": {"name_en": "name", "address_en": "address"},
    "ProductOptionGroup": {"name_en": "name"},
    "ProductOption": {"name_en": "name"},
    "DeliveryZone": {"name_en": "name"},
    "Coupon": {"description_en": "description"},
}


def fill_english() -> int:
    """Fill blank English fields of known demo text. Never overwrites what staff typed."""
    from django.apps import apps

    changed = 0
    for model_name, fields in FIELDS.items():
        model = apps.get_model("restaurant", model_name)
        for row in model.objects.all():
            updates = {
                target: english(getattr(row, source))
                for target, source in fields.items()
                if not getattr(row, target) and english(getattr(row, source))
            }
            if model_name == "Product" and not row.tags_en and english_tags(row.tags):
                updates["tags_en"] = english_tags(row.tags)
            if updates:
                model.objects.filter(pk=row.pk).update(**updates)
                changed += 1
    return changed
