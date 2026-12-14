from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db.models import ProtectedError
from django.test import TestCase

from restaurant.models import (
    Category,
    Order,
    OrderItem,
    Product,
    RestaurantSettings,
)


class ModelTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name="المشويات", slug="grills")
        self.product = Product.objects.create(
            category=self.category, name="كباب مشوي", slug="kebab",
            price=Decimal("100.00"),
        )

    def test_old_price_cannot_be_below_current_price(self):
        self.product.old_price = Decimal("90.00")
        with self.assertRaises(ValidationError):
            self.product.full_clean()

    def test_settings_are_a_single_row_and_cannot_be_deleted(self):
        settings = RestaurantSettings.get_solo()
        second = RestaurantSettings(name="محاولة إنشاء إعدادات ثانية")
        second.save()
        self.assertEqual(second.pk, 1)
        self.assertEqual(RestaurantSettings.objects.count(), 1)
        self.assertEqual(RestaurantSettings.objects.get(pk=1).name, second.name)
        with self.assertRaises(ProtectedError):
            settings.delete()

    def test_order_item_save_always_recalculates_line_total(self):
        order = Order.objects.create(
            customer_name="أحمد محمد", phone="01012345678",
            address="شارع تجريبي في القاهرة", area="القاهرة",
            subtotal=Decimal("200.00"), delivery_fee=Decimal("35.00"),
            total=Decimal("235.00"),
        )
        item = OrderItem.objects.create(
            order=order, product=self.product, product_name="كباب مشوي",
            unit_price=Decimal("100.00"), quantity=2, line_total=Decimal("1.00"),
        )
        item.refresh_from_db()
        self.assertEqual(item.line_total, Decimal("200.00"))

    def test_order_model_validates_delivery_and_total(self):
        order = Order.objects.create(
            customer_name="أحمد محمد", phone="01012345678",
            subtotal=Decimal("100.00"), delivery_fee=Decimal("35.00"),
            total=Decimal("999.00"),
        )
        with self.assertRaises(ValidationError):
            order.full_clean()
