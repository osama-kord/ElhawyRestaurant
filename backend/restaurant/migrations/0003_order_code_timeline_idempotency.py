import secrets

import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models

STATUS_CHOICES = [
    ("pending", "قيد الانتظار"),
    ("confirmed", "تم التأكيد"),
    ("preparing", "جارٍ التحضير"),
    ("on_the_way", "في الطريق"),
    ("completed", "مكتمل"),
    ("cancelled", "ملغي"),
]


def backfill(apps, schema_editor):
    Order = apps.get_model("restaurant", "Order")
    OrderStatusEvent = apps.get_model("restaurant", "OrderStatusEvent")
    used = set()
    for order in Order.objects.all().iterator():
        code = None
        while code is None or code in used:
            code = f"{secrets.randbelow(900000) + 100000}"
        used.add(code)
        order.code = code
        order.save(update_fields=["code"])
        OrderStatusEvent.objects.create(order=order, status="pending", created_at=order.created_at)
        if order.status != "pending":
            OrderStatusEvent.objects.create(order=order, status=order.status, created_at=order.updated_at)


class Migration(migrations.Migration):
    dependencies = [
        ("restaurant", "0002_paymentattempt_paymentevent_whatsappnotification_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="code",
            field=models.CharField(editable=False, max_length=8, null=True),
        ),
        migrations.AddField(
            model_name="order",
            name="idempotency_key",
            field=models.CharField(blank=True, editable=False, max_length=64, null=True, unique=True),
        ),
        migrations.AddField(
            model_name="order",
            name="eta_minutes",
            field=models.PositiveSmallIntegerField(
                default=0, help_text="الوقت المتوقع للتجهيز (وللتوصيل إن وجد) بالدقائق."
            ),
        ),
        migrations.AddField(
            model_name="order",
            name="updated_at",
            field=models.DateTimeField(auto_now=True, default=django.utils.timezone.now),
            preserve_default=False,
        ),
        migrations.CreateModel(
            name="OrderStatusEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("status", models.CharField(choices=STATUS_CHOICES, max_length=16)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now)),
                (
                    "order",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="status_events",
                        to="restaurant.order",
                    ),
                ),
            ],
            options={
                "verbose_name": "تغيير حالة",
                "verbose_name_plural": "سجل حالات الطلب",
                "ordering": ["created_at", "id"],
                "indexes": [models.Index(fields=["order", "created_at"], name="order_status_event_idx")],
            },
        ),
        migrations.RunPython(backfill, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="order",
            name="code",
            field=models.CharField(editable=False, max_length=8, unique=True),
        ),
    ]
