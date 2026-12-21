<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\RestaurantSettings;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthManageTest extends TestCase
{
    use RefreshDatabase;

    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        RestaurantSettings::getSolo()->update([
            'delivery_fee' => 35,
            'minimum_order' => 100,
            'currency' => 'EGP',
        ]);

        $category = Category::query()->create([
            'name' => 'المشويات',
            'slug' => 'grills',
            'order' => 1,
            'is_active' => true,
        ]);

        $this->product = Product::query()->create([
            'name' => 'كباب مشوي',
            'slug' => 'kebab-mashwi',
            'order' => 1,
            'is_active' => true,
            'category_id' => $category->id,
            'price' => 190,
            'is_available' => true,
        ]);
    }

    private function staff(): User
    {
        return User::factory()->create(['username' => 'staff1', 'is_staff' => true]);
    }

    private function actingAsStaff(?User $user = null): static
    {
        return $this->actingAs($user ?? $this->staff())
            ->withSession(['_token' => 'test-token'])
            ->withHeader('X-CSRFToken', 'test-token');
    }

    private function makeOrder(): Order
    {
        return Order::query()->create([
            'customer_name' => 'أحمد محمد',
            'phone' => '01012345678',
            'subtotal' => 190,
            'delivery_fee' => 35,
            'total' => 225,
            'status' => 'pending',
            'payment_method' => 'cash',
            'payment_status' => 'not_required',
            'fulfillment_type' => 'delivery',
        ]);
    }

    // --- Auth -------------------------------------------------------------

    public function test_csrf_endpoint_returns_ok(): void
    {
        $this->getJson('/api/auth/csrf/')->assertOk()->assertJson(['ok' => true]);
    }

    public function test_login_succeeds_with_valid_credentials(): void
    {
        $this->staff();

        $this->postJson('/api/auth/login/', ['username' => 'staff1', 'password' => 'password'])
            ->assertOk()
            ->assertJsonPath('username', 'staff1')
            ->assertJsonPath('is_staff', true);
    }

    public function test_login_fails_with_wrong_password(): void
    {
        $this->staff();

        $this->postJson('/api/auth/login/', ['username' => 'staff1', 'password' => 'wrong'])
            ->assertStatus(401)
            ->assertJson(['detail' => 'اسم المستخدم أو كلمة المرور غير صحيحة.']);
    }

    public function test_login_requires_credentials(): void
    {
        $this->postJson('/api/auth/login/', [])->assertStatus(400);
    }

    public function test_non_staff_account_cannot_login_to_dashboard(): void
    {
        User::factory()->create(['username' => 'customer', 'is_staff' => false]);

        $this->postJson('/api/auth/login/', ['username' => 'customer', 'password' => 'password'])
            ->assertStatus(403);
    }

    public function test_me_requires_authentication(): void
    {
        $this->getJson('/api/auth/me/')->assertStatus(401);
    }

    public function test_me_returns_current_staff_user(): void
    {
        $this->actingAsStaff()->getJson('/api/auth/me/')
            ->assertOk()
            ->assertJsonPath('username', 'staff1');
    }

    public function test_logout_succeeds(): void
    {
        $this->actingAsStaff()
            ->postJson('/api/auth/logout/', [])
            ->assertOk()
            ->assertJson(['ok' => true]);
    }

    // --- Manage guards ----------------------------------------------------

    public function test_manage_requires_authentication(): void
    {
        $this->getJson('/api/manage/orders/')->assertStatus(401);
    }

    public function test_manage_forbids_non_staff(): void
    {
        $customer = User::factory()->create(['username' => 'customer', 'is_staff' => false]);

        $this->actingAs($customer)->getJson('/api/manage/orders/')->assertStatus(403);
    }

    public function test_manage_blocks_authenticated_write_without_csrf_token(): void
    {
        $this->actingAs($this->staff())
            ->postJson('/api/manage/orders/'.$this->makeOrder()->order_number.'/status/', ['status' => 'confirmed'])
            ->assertStatus(403);
    }

    // --- Manage endpoints -------------------------------------------------

    public function test_orders_endpoint_is_paginated(): void
    {
        $this->makeOrder();
        $this->makeOrder();

        $this->actingAsStaff()->getJson('/api/manage/orders/')
            ->assertOk()
            ->assertJsonStructure(['count', 'next', 'previous', 'results'])
            ->assertJsonPath('count', 2);
    }

    public function test_stats_endpoint_returns_aggregates(): void
    {
        $this->makeOrder();

        $this->actingAsStaff()->getJson('/api/manage/stats/')
            ->assertOk()
            ->assertJsonStructure(['currency', 'today', 'totals', 'status_counts', 'daily'])
            ->assertJsonPath('totals.orders', 1);
    }

    public function test_settings_can_be_patched(): void
    {
        $this->actingAsStaff()
            ->patchJson('/api/manage/settings/', ['tagline' => 'نكهة النار'])
            ->assertOk()
            ->assertJsonPath('tagline', 'نكهة النار');
    }

    public function test_product_can_be_patched(): void
    {
        $this->actingAsStaff()
            ->patchJson("/api/manage/products/{$this->product->id}/", ['price' => '195.00'])
            ->assertOk()
            ->assertJsonPath('price', '195.00');
    }

    public function test_order_status_can_be_updated(): void
    {
        $order = $this->makeOrder();

        $this->actingAsStaff()
            ->postJson("/api/manage/orders/{$order->order_number}/status/", ['status' => 'confirmed'])
            ->assertOk()
            ->assertJsonPath('status', 'confirmed');

        $this->assertDatabaseHas('orders', ['id' => $order->id, 'status' => 'confirmed']);
    }

    public function test_order_status_update_rejects_invalid_value(): void
    {
        $order = $this->makeOrder();

        $this->actingAsStaff()
            ->postJson("/api/manage/orders/{$order->order_number}/status/", ['status' => 'bogus'])
            ->assertStatus(400);
    }
}
