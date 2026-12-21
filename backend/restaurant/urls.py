from django.urls import path

from .views import (
    BranchListView,
    CategoryListView,
    CouponCheckView,
    DeliveryZoneListView,
    OrderCreateView,
    OrderTrackingView,
    PaymobCheckoutView,
    PaymobWebhookView,
    ProductDetailView,
    ProductListView,
    RestaurantSettingsView,
    health_view,
)
from .views_auth import CsrfView, LoginView, LogoutView, MeView
from .views_manage import (
    ManageBranchListView,
    ManageBranchUpdateView,
    ManageCouponDetailView,
    ManageCouponListView,
    ManageDeliveryZoneDetailView,
    ManageDeliveryZoneListView,
    ManageOrderDetailView,
    ManageOrderListView,
    ManageOrderStatusView,
    ManageSettingsView,
    ManageStatsView,
)

from .views_push import ManagePushView, OrderPushView, PushKeyView
from .views_menu import (
    ManageCategoryDetailView,
    ManageCategoryImageView,
    ManageCategoryListView,
    ManageProductDetailView,
    ManageProductImageView,
    ManageProductListView,
)
from .views_staff import ManageStaffDetailView, ManageStaffListView
from .views_tables import (
    ManageTableBulkView, ManageTableCallActionView, ManageTableCallListView, ManageTableDetailView,
    ManageTableListView, ManageTableRotateView, TableCallCancelView, TableCallsView, TableLookupView,
)
from .views_kitchen import KitchenActionView, KitchenBoardView
from .views_reports import ManageActivityListView, ManageDailySummaryView, ManageOrdersExportView

urlpatterns = [
    path("health/", health_view, name="health"),
    path("settings/", RestaurantSettingsView.as_view(), name="settings"),
    path("categories/", CategoryListView.as_view(), name="categories"),
    path("products/", ProductListView.as_view(), name="products"),
    path("products/<slug:slug>/", ProductDetailView.as_view(), name="product-detail"),
    path("branches/", BranchListView.as_view(), name="branches"),
    path("coupons/check/", CouponCheckView.as_view(), name="coupon-check"),
    path("manage/coupons/", ManageCouponListView.as_view(), name="manage-coupons"),
    path("manage/coupons/<int:pk>/", ManageCouponDetailView.as_view(), name="manage-coupon-detail"),
    path("delivery-zones/", DeliveryZoneListView.as_view(), name="delivery-zones"),
    path("orders/", OrderCreateView.as_view(), name="orders-create"),
    path("push/key/", PushKeyView.as_view(), name="push-key"),
    path("orders/<uuid:order_number>/push/", OrderPushView.as_view(), name="order-push"),
    path("manage/push/", ManagePushView.as_view(), name="manage-push"),
    path("manage/staff/", ManageStaffListView.as_view(), name="manage-staff"),
    path("manage/staff/<int:pk>/", ManageStaffDetailView.as_view(), name="manage-staff-detail"),
    path("kitchen/orders/", KitchenBoardView.as_view(), name="kitchen-board"),
    path("kitchen/orders/<uuid:order_number>/<str:action>/", KitchenActionView.as_view(), name="kitchen-action"),
    path("manage/activity/", ManageActivityListView.as_view(), name="manage-activity"),
    path("manage/reports/daily/", ManageDailySummaryView.as_view(), name="manage-daily-summary"),
    path("manage/reports/orders.xlsx", ManageOrdersExportView.as_view(), name="manage-orders-export"),
    path(
        "orders/<uuid:order_number>/track/",
        OrderTrackingView.as_view(),
        name="order-track",
    ),
    path(
        "orders/<uuid:order_number>/payments/paymob/",
        PaymobCheckoutView.as_view(),
        name="paymob-checkout",
    ),
    path(
        "payments/paymob/webhook/",
        PaymobWebhookView.as_view(),
        name="paymob-webhook",
    ),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    path("auth/csrf/", CsrfView.as_view(), name="auth-csrf"),
    path("manage/orders/", ManageOrderListView.as_view(), name="manage-orders"),
    path(
        "manage/orders/<uuid:order_number>/",
        ManageOrderDetailView.as_view(),
        name="manage-order-detail",
    ),
    path(
        "manage/orders/<uuid:order_number>/status/",
        ManageOrderStatusView.as_view(),
        name="manage-order-status",
    ),
    path("manage/products/", ManageProductListView.as_view(), name="manage-products"),
    path("manage/products/<int:pk>/", ManageProductDetailView.as_view(), name="manage-product-update"),
    path("manage/products/<int:pk>/image/", ManageProductImageView.as_view(), name="manage-product-image"),
    path("tables/<str:token>/", TableLookupView.as_view(), name="table-lookup"),
    path("tables/<str:token>/calls/", TableCallsView.as_view(), name="table-calls"),
    path("tables/<str:token>/calls/<int:pk>/", TableCallCancelView.as_view(), name="table-call-cancel"),
    path("manage/table-calls/", ManageTableCallListView.as_view(), name="manage-table-calls"),
    path("manage/table-calls/<int:pk>/", ManageTableCallActionView.as_view(), name="manage-table-call-action"),
    path("manage/tables/", ManageTableListView.as_view(), name="manage-tables"),
    path("manage/tables/bulk/", ManageTableBulkView.as_view(), name="manage-tables-bulk"),
    path("manage/tables/<int:pk>/", ManageTableDetailView.as_view(), name="manage-table-detail"),
    path("manage/tables/<int:pk>/rotate/", ManageTableRotateView.as_view(), name="manage-table-rotate"),
    path("manage/categories/", ManageCategoryListView.as_view(), name="manage-categories"),
    path("manage/categories/<int:pk>/", ManageCategoryDetailView.as_view(), name="manage-category-detail"),
    path("manage/categories/<int:pk>/image/", ManageCategoryImageView.as_view(), name="manage-category-image"),
    path("manage/settings/", ManageSettingsView.as_view(), name="manage-settings"),
    path("manage/stats/", ManageStatsView.as_view(), name="manage-stats"),
    path("manage/delivery-zones/", ManageDeliveryZoneListView.as_view(), name="manage-zones"),
    path(
        "manage/delivery-zones/<int:pk>/",
        ManageDeliveryZoneDetailView.as_view(),
        name="manage-zone-detail",
    ),
    path("manage/branches/", ManageBranchListView.as_view(), name="manage-branches"),
    path(
        "manage/branches/<int:pk>/",
        ManageBranchUpdateView.as_view(),
        name="manage-branch-update",
    ),
]
