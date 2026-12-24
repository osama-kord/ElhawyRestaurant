"""Menu editing for managers: dishes with their choices, and categories."""
from __future__ import annotations

import secrets
from decimal import Decimal

from django.db import transaction
from django.utils.text import slugify
from rest_framework import serializers

from .models import Category, Product, ProductOption, ProductOptionGroup
from .serializers import image_url

MAX_GROUPS = 10
MAX_OPTIONS = 30


def unique_slug(model, wanted: str, fallback_prefix: str, exclude_pk=None) -> str:
    """URL-safe English slug. Arabic names give no slug, so those get prefix-xxxx."""
    base = slugify(wanted or "")[:60].strip("-") or f"{fallback_prefix}-{secrets.token_hex(3)}"
    slug, n = base, 2
    others = model.objects.exclude(pk=exclude_pk) if exclude_pk else model.objects.all()
    while others.filter(slug=slug).exists():
        slug, n = f"{base}-{n}", n + 1
    return slug


class OptionSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)
    price_delta = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"), default=Decimal("0"))

    class Meta:
        model = ProductOption
        fields = ["id", "name", "name_en", "price_delta", "is_available"]


class OptionGroupSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)
    options = OptionSerializer(many=True)

    class Meta:
        model = ProductOptionGroup
        fields = ["id", "name", "name_en", "min_select", "max_select", "options"]

    def validate(self, attrs):
        name = attrs.get("name", "").strip()
        options = attrs.get("options", [])
        if not options:
            raise serializers.ValidationError(f"«{name}»: ضيف اختيار واحد على الأقل.")
        if len(options) > MAX_OPTIONS:
            raise serializers.ValidationError(f"«{name}»: أقصى حاجة {MAX_OPTIONS} اختيار.")
        if attrs["max_select"] < max(1, attrs["min_select"]):
            raise serializers.ValidationError(f"«{name}»: أقصى عدد لازم يكون أكبر من أو يساوي الأقل.")
        if attrs["min_select"] > len(options):
            raise serializers.ValidationError(f"«{name}»: العميل مطلوب منه يختار أكتر من الاختيارات الموجودة.")
        names = [option["name"].strip() for option in options]
        if len(set(names)) != len(names):
            raise serializers.ValidationError(f"«{name}»: فيه اختيار متكرر.")
        return attrs


class ManageMenuProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    slug = serializers.CharField(max_length=140, required=False, allow_blank=True)
    image = serializers.SerializerMethodField()
    option_groups = OptionGroupSerializer(many=True, required=False)
    tags = serializers.ListField(child=serializers.CharField(max_length=40, allow_blank=True, trim_whitespace=True),
                                 required=False, max_length=40)
    tags_en = serializers.ListField(child=serializers.CharField(max_length=40, allow_blank=True, trim_whitespace=True),
                                    required=False, max_length=40)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"),
                                     error_messages={"min_value": "السعر لازم يكون أكبر من صفر."})

    class Meta:
        model = Product
        fields = [
            "id", "category", "category_name", "name", "name_en", "slug", "description",
            "description_en", "long_description", "long_description_en",
            "price", "old_price", "image", "is_active", "is_available", "is_featured", "is_popular",
            "preparation_minutes", "calories", "tags", "tags_en", "order", "option_groups",
        ]
        read_only_fields = ["id"]

    def get_image(self, obj) -> str | None:
        return image_url(obj.image)

    def validate_option_groups(self, groups):
        if len(groups) > MAX_GROUPS:
            raise serializers.ValidationError(f"أقصى حاجة {MAX_GROUPS} مجموعات اختيارات.")
        return groups

    def validate_tags(self, tags):
        cleaned = list(dict.fromkeys(tag for tag in tags if tag))
        if len(cleaned) > 20:
            raise serializers.ValidationError("أقصى حاجة 20 وسم.")
        return cleaned

    validate_tags_en = validate_tags

    def validate(self, attrs):
        price = attrs.get("price", getattr(self.instance, "price", None))
        old_price = attrs.get("old_price", getattr(self.instance, "old_price", None))
        if price is not None and old_price is not None and old_price < price:
            raise serializers.ValidationError({"old_price": "السعر قبل الخصم لازم يكون أعلى من السعر الحالي (أو سيبه فاضي)."})
        if self.instance is None and "category" not in attrs:
            raise serializers.ValidationError({"category": "اختار القسم."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        groups = validated_data.pop("option_groups", [])
        wanted = validated_data.pop("slug", "") or validated_data["name"]
        validated_data["slug"] = unique_slug(Product, wanted, "dish")
        if "order" not in validated_data:
            last = Product.objects.filter(category=validated_data["category"]).order_by("-order").first()
            validated_data["order"] = (last.order + 1) if last else 1
        product = Product.objects.create(**validated_data)
        self._sync_groups(product, groups)
        return product

    @transaction.atomic
    def update(self, instance, validated_data):
        groups = validated_data.pop("option_groups", None)
        if "slug" in validated_data:
            wanted = validated_data.pop("slug")
            if wanted and wanted != instance.slug:
                instance.slug = unique_slug(Product, wanted, "dish", exclude_pk=instance.pk)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()
        if groups is not None:
            self._sync_groups(instance, groups)
        return instance

    def _sync_groups(self, product, groups):
        """Match by id: keep, update, add, and remove what the manager deleted."""
        existing = {group.pk: group for group in product.option_groups.prefetch_related("options")}
        kept_groups = []
        for g_index, data in enumerate(groups, start=1):
            options = data.pop("options")
            group = existing.get(data.pop("id", None))
            if group is None:
                group = ProductOptionGroup(product=product)
            for field, value in data.items():
                setattr(group, field, value.strip() if isinstance(value, str) else value)
            group.order = g_index
            group.save()
            kept_groups.append(group.pk)
            current = {option.pk: option for option in group.options.all()}
            kept_options = []
            for o_index, option_data in enumerate(options, start=1):
                option = current.get(option_data.pop("id", None)) or ProductOption(group=group)
                for field, value in option_data.items():
                    setattr(option, field, value.strip() if isinstance(value, str) else value)
                option.order = o_index
                option.save()
                kept_options.append(option.pk)
            group.options.exclude(pk__in=kept_options).delete()
        product.option_groups.exclude(pk__in=kept_groups).delete()


class ManageCategorySerializer(serializers.ModelSerializer):
    slug = serializers.CharField(max_length=140, required=False, allow_blank=True)
    image = serializers.SerializerMethodField()
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = [
            "id", "name", "name_en", "slug", "description", "description_en", "image", "icon",
            "order", "is_active", "product_count",
        ]
        read_only_fields = ["id"]

    def get_image(self, obj) -> str | None:
        return image_url(obj.image)

    def validate_name(self, value):
        value = value.strip()
        clash = Category.objects.filter(name=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError("فيه قسم بنفس الاسم.")
        return value

    def create(self, validated_data):
        wanted = validated_data.pop("slug", "") or validated_data["name"]
        validated_data["slug"] = unique_slug(Category, wanted, "section")
        if "order" not in validated_data:
            last = Category.objects.order_by("-order").first()
            validated_data["order"] = (last.order + 1) if last else 1
        return Category.objects.create(**validated_data)

    def update(self, instance, validated_data):
        wanted = validated_data.pop("slug", None)
        if wanted and wanted != instance.slug:
            instance.slug = unique_slug(Category, wanted, "section", exclude_pk=instance.pk)
        return super().update(instance, validated_data)
