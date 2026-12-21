from datetime import time
import io
import json
import urllib.error
from decimal import Decimal
from unittest.mock import MagicMock, patch

from django.test import TestCase, override_settings

from restaurant.models import (
    Category,
    Order,
    OrderItem,
    PaymentAttempt,
    PaymentEvent,
    Product,
    RestaurantSettings,
    WhatsAppNotification,
)
from restaurant.services.orders import transition_order_status
from restaurant.services.paymob import (
    PaymobError,
    calculate_hmac,
    create_checkout,
    process_webhook,
)
from restaurant.services.whatsapp import (
    WhatsAppError,
    enqueue_order_notifications,
    send_pending_notifications,
    send_template,
    to_e164,
)


class WhatsAppServiceTests(TestCase):
    def setUp(self):
        RestaurantSettings.objects.create(
            opens_at=time(0, 0), closes_at=time(0, 0),  # open 24h: tests run at any hour
            name="مطعم الحاوي", phone="01000000000", whatsapp="01000000000"
        )
        category = Category.objects.create(name="المشويات", slug="grills")
        product = Product.objects.create(
            category=category, name="كباب مشوي", slug="kebab", price=Decimal("200.00")
        )
        self.order = Order.objects.create(
            customer_name="أحمد محمد",
            phone="01012345678",
            address="شارع عباس العقاد، مدينة نصر",
            area="مدينة نصر",
            fulfillment_type="delivery",
            payment_method="cash",
            subtotal=Decimal("200.00"),
            total=Decimal("200.00"),
        )
        self.product = product

    def test_egyptian_numbers_are_converted_to_e164(self):
        self.assertEqual(to_e164("01012345678"), "+201012345678")
        self.assertEqual(to_e164("+201012345678"), "+201012345678")
        self.assertEqual(to_e164("abc"), "")

    @override_settings(
        WHATSAPP_ENABLED=True,
        WHATSAPP_ACCESS_TOKEN="test-token",
        WHATSAPP_PHONE_NUMBER_ID="123456",
        WHATSAPP_CUSTOMER_TEMPLATE="order_status",
        WHATSAPP_ADMIN_TEMPLATE="new_order",
        WHATSAPP_ADMIN_RECIPIENTS=["201000000000"],
    )
    def test_notifications_are_queued_once_per_event_and_recipient(self):
        first = enqueue_order_notifications(self.order, "created")
        second = enqueue_order_notifications(self.order, "created")
        self.assertEqual(len(first), 2)
        self.assertEqual(len(second), 2)
        self.assertEqual(WhatsAppNotification.objects.count(), 2)
        customer = WhatsAppNotification.objects.get(audience="customer")
        self.assertEqual(customer.recipient, "+201012345678")
        self.assertEqual(customer.parameters[0], str(self.order.order_number))

    @override_settings(
        WHATSAPP_ENABLED=True,
        WHATSAPP_ACCESS_TOKEN="test-token",
        WHATSAPP_PHONE_NUMBER_ID="123456",
        WHATSAPP_CUSTOMER_TEMPLATE="order_status",
    )
    def test_template_request_uses_meta_cloud_api_payload(self):
        notification = enqueue_order_notifications(self.order, "created")[0]
        response = MagicMock()
        response.__enter__.return_value = response
        response.read.return_value = json.dumps(
            {"messages": [{"id": "wamid.test"}]}
        ).encode()
        with patch(
            "restaurant.services.whatsapp.urllib.request.urlopen",
            return_value=response,
        ) as mocked:
            message_id = send_template(notification)
        self.assertEqual(message_id, "wamid.test")
        request = mocked.call_args.args[0]
        self.assertEqual(
            request.full_url,
            "https://graph.facebook.com/v27.0/123456/messages",
        )
        self.assertEqual(request.get_header("Authorization"), "Bearer test-token")
        payload = json.loads(request.data)
        self.assertEqual(payload["messaging_product"], "whatsapp")
        self.assertEqual(payload["recipient_type"], "individual")
        self.assertEqual(payload["to"], "+201012345678")
        self.assertEqual(payload["template"]["name"], "order_status")
        self.assertEqual(payload["template"]["language"]["code"], "ar")

    @override_settings(
        WHATSAPP_ENABLED=True,
        WHATSAPP_ACCESS_TOKEN="test-token",
        WHATSAPP_PHONE_NUMBER_ID="123456",
        WHATSAPP_CUSTOMER_TEMPLATE="order_status",
        WHATSAPP_MAX_ATTEMPTS=3,
    )
    def test_failed_send_is_scheduled_for_retry(self):
        enqueue_order_notifications(self.order, "created")
        error = urllib.error.HTTPError(
            "https://graph.facebook.com",
            429,
            "Too Many Requests",
            {},
            io.BytesIO(json.dumps({"error": {"message": "Rate limited"}}).encode()),
        )
        with patch(
            "restaurant.services.whatsapp.urllib.request.urlopen",
            side_effect=error,
        ):
            result = send_pending_notifications()
        notification = WhatsAppNotification.objects.get()
        self.assertEqual(result["pending"], 1)
        self.assertEqual(notification.status, "pending")
        self.assertEqual(notification.attempts, 1)
        self.assertIn("Rate limited", notification.last_error)
        self.assertGreater(notification.next_attempt_at, notification.updated_at)

    def test_disabled_whatsapp_does_not_queue_messages(self):
        self.assertEqual(enqueue_order_notifications(self.order, "created"), [])
        self.assertEqual(WhatsAppNotification.objects.count(), 0)
        with self.assertRaises(WhatsAppError):
            send_template(WhatsAppNotification())

    @override_settings(
        WHATSAPP_ENABLED=True,
        WHATSAPP_ACCESS_TOKEN="test-token",
        WHATSAPP_PHONE_NUMBER_ID="123456",
        WHATSAPP_CUSTOMER_TEMPLATE="order_status",
        WHATSAPP_MAX_ATTEMPTS=5,
    )
    def test_terminal_whatsapp_error_is_not_retried(self):
        enqueue_order_notifications(self.order, "created")
        error = urllib.error.HTTPError(
            "https://graph.facebook.com",
            400,
            "Bad Request",
            {},
            io.BytesIO(json.dumps({"error": {"message": "Opted out", "code": 131050}}).encode()),
        )
        with patch(
            "restaurant.services.whatsapp.urllib.request.urlopen",
            side_effect=error,
        ):
            result = send_pending_notifications()
        notification = WhatsAppNotification.objects.get()
        self.assertEqual(result["failed"], 1)
        self.assertEqual(notification.status, "failed")
        self.assertEqual(notification.attempts, 1)


PAYMOB_SETTINGS = {
    "PAYMOB_ENABLED": True,
    "PAYMOB_API_KEY": "api-key",
    "PAYMOB_SECRET_KEY": "secret-key",
    "PAYMOB_HMAC_SECRET": "hmac-secret",
    "PAYMOB_PUBLIC_KEY": "public-key",
    "PAYMOB_CARD_INTEGRATION_ID": "123",
    "PAYMOB_WALLET_INTEGRATION_ID": "",
    "PAYMOB_BASE_URL": "https://accept.paymob.com",
    "PAYMOB_CHECKOUT_BASE_URL": "https://eg.checkout.paymob.com",
    "BACKEND_BASE_URL": "https://api.example.com",
    "FRONTEND_BASE_URL": "https://elhawy.example.com",
}


@override_settings(**PAYMOB_SETTINGS)
class PaymobServiceTests(TestCase):
    def setUp(self):
        RestaurantSettings.objects.create(
            opens_at=time(0, 0), closes_at=time(0, 0),  # open 24h: tests run at any hour
            name="مطعم الحاوي", phone="01000000000", whatsapp="01000000000"
        )
        category = Category.objects.create(name="المشويات", slug="grills")
        product = Product.objects.create(
            category=category, name="كباب مشوي", slug="kebab", price=Decimal("200.00")
        )
        self.order = Order.objects.create(
            customer_name="أحمد محمد",
            phone="01012345678",
            address="شارع عباس العقاد، مدينة نصر",
            area="مدينة نصر",
            fulfillment_type="delivery",
            payment_method="paymob",
            payment_status="pending",
            subtotal=Decimal("200.00"),
            delivery_fee=Decimal("35.00"),
            total=Decimal("235.00"),
        )
        OrderItem.objects.create(
            order=self.order,
            product=product,
            product_name=product.name,
            unit_price=product.price,
            quantity=1,
            line_total=Decimal("200.00"),
        )

    def _attempt(self):
        return PaymentAttempt.objects.create(
            order=self.order,
            intention_id="pi_test_1",
            amount=self.order.total,
            currency="EGP",
        )

    def _transaction(self, attempt, **overrides):
        obj = {
            "id": "txn-1",
            "amount_cents": 23500,
            "currency": "EGP",
            "created_at": "2026-11-30T12:00:00Z",
            "error_occured": False,
            "has_parent_transaction": False,
            "integration_id": "123",
            "is_3d_secure": False,
            "is_auth": False,
            "is_capture": False,
            "is_refunded": False,
            "is_standalone_payment": False,
            "is_voided": False,
            "owner": "1",
            "pending": False,
            "success": True,
            "order": {"id": 999, "merchant_order_id": str(self.order.order_number)},
            "source_data": {"pan": "2345", "sub_type": "VISA", "type": "card"},
            "payment_key_claims": {"next_payment_intention": attempt.intention_id},
            "data": {"txn_response_code": "APPROVED"},
        }
        obj.update(overrides)
        return obj

    def test_checkout_creates_intention_and_hosted_url(self):
        response = MagicMock()
        response.__enter__.return_value = response
        response.read.return_value = json.dumps(
            {"id": "pi_test_1", "client_secret": "cs_test_1"}
        ).encode()
        with patch(
            "restaurant.services.paymob.urllib.request.urlopen",
            return_value=response,
        ) as mocked:
            attempt, url = create_checkout(self.order)
        self.assertEqual(attempt.intention_id, "pi_test_1")
        self.assertEqual(attempt.amount, Decimal("235.00"))
        self.assertIn("publicKey=public-key", url)
        self.assertIn("clientSecret=cs_test_1", url)
        request = mocked.call_args.args[0]
        self.assertEqual(request.full_url, "https://accept.paymob.com/v1/intention/")
        self.assertEqual(request.get_header("Authorization"), "Token secret-key")
        payload = json.loads(request.data)
        self.assertEqual(payload["amount"], 23500)
        self.assertEqual(payload["currency"], "EGP")
        self.assertEqual(payload["payment_methods"], [123])
        self.assertEqual(payload["special_reference"], str(self.order.order_number))
        self.assertEqual(
            payload["notification_url"],
            "https://api.example.com/api/payments/paymob/webhook/",
        )
        self.assertEqual(
            payload["redirection_url"],
            f"https://elhawy.example.com/order-success/{self.order.order_number}",
        )
        self.assertEqual(payload["billing_data"]["phone_number"], "01012345678")

    def test_verified_webhook_marks_order_paid_and_is_idempotent(self):
        attempt = self._attempt()
        obj = self._transaction(attempt)
        signature = calculate_hmac(obj)
        verified = {"success": True, "pending": False, "amount_cents": 23500, "currency": "EGP"}
        with patch("restaurant.services.paymob.inquire_transaction", return_value=verified):
            first = process_webhook({"type": "TRANSACTION", "obj": obj}, signature)
            second = process_webhook({"type": "TRANSACTION", "obj": obj}, signature)
        self.assertFalse(first["duplicate"])
        self.assertTrue(second["duplicate"])
        self.order.refresh_from_db()
        attempt.refresh_from_db()
        self.assertEqual(self.order.payment_status, "paid")
        self.assertEqual(self.order.status, "confirmed")
        self.assertEqual(attempt.status, "paid")
        self.assertEqual(attempt.transaction_id, "txn-1")
        self.assertEqual(PaymentEvent.objects.count(), 1)

    def test_invalid_hmac_is_rejected(self):
        attempt = self._attempt()
        obj = self._transaction(attempt)
        with self.assertRaises(PaymobError) as caught:
            process_webhook({"type": "TRANSACTION", "obj": obj}, "bad-signature")
        self.assertEqual(caught.exception.status_code, 401)
        self.assertEqual(PaymentEvent.objects.count(), 0)

    def test_amount_mismatch_is_rejected(self):
        attempt = self._attempt()
        obj = self._transaction(attempt, success=False, amount_cents=100)
        signature = calculate_hmac(obj)
        with self.assertRaises(PaymobError) as caught:
            process_webhook({"type": "TRANSACTION", "obj": obj}, signature)
        self.assertEqual(caught.exception.status_code, 400)
        self.order.refresh_from_db()
        self.assertEqual(self.order.payment_status, "pending")

    def test_failed_webhook_does_not_downgrade_paid_order(self):
        attempt = self._attempt()
        attempt.status = "paid"
        attempt.save(update_fields=["status"])
        self.order.payment_status = "paid"
        self.order.status = "confirmed"
        self.order.save(update_fields=["payment_status", "status"])
        obj = self._transaction(attempt, success=False)
        signature = calculate_hmac(obj)
        process_webhook({"type": "TRANSACTION", "obj": obj}, signature)
        self.order.refresh_from_db()
        attempt.refresh_from_db()
        self.assertEqual(self.order.payment_status, "paid")
        self.assertEqual(attempt.status, "paid")


class OrderTransitionTests(TestCase):
    def setUp(self):
        self.order = Order.objects.create(
            customer_name="أحمد محمد",
            phone="01012345678",
            address="شارع عباس العقاد، مدينة نصر",
            area="مدينة نصر",
            fulfillment_type="delivery",
            payment_method="paymob",
            payment_status="pending",
            subtotal=Decimal("200.00"),
            total=Decimal("200.00"),
        )

    def test_unpaid_online_order_cannot_be_confirmed(self):
        with self.assertRaises(ValueError):
            transition_order_status(self.order, "confirmed")
        self.order.payment_status = "paid"
        self.order.save(update_fields=["payment_status"])
        self.assertTrue(transition_order_status(self.order, "confirmed"))
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, "confirmed")
