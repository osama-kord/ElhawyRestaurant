<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Category;
use App\Models\Product;
use App\Models\RestaurantSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OrderApiTest extends TestCase
{
    use RefreshDatabase;

    private Product $product;

    private Branch $branch;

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

        $this->branch = Branch::query()->create([
            'name' => 'الحاوي مدينة نصر',
            'slug' => 'nasr-city',
            'order' => 1,
            'is_active' => true,
            'address' => 'شارع عباس العقاد 12، مدينة نصر',
            'phone' => '01000000000',
        ]);
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'customer_name' => 'أحمد محمد',
            'phone' => '01012345678',
            'address' => 'شارع التحرير 12 الدور الثالث',
            'area' => 'الدقي',
            'branch' => $this->branch->id,
            'fulfillment_type' => 'delivery',
            'payment_method' => 'cash',
            'items' => [
                ['product_id' => $this->product->id, 'quantity' => 2],
            ],
        ], $overrides);
    }

    public function test_order_can_be_created(): void
    {
        $response = $this->postJson('/api/orders/', $this->payload())->assertCreated();

        $response
            ->assertJsonPath('customer_name', 'أحمد محمد')
            ->assertJsonPath('status', 'pending')
            ->assertJsonPath('payment_status', 'not_required')
            ->assertJsonPath('subtotal', '380.00')
            ->assertJsonPath('delivery_fee', '35.00')
            ->assertJsonPath('total', '415.00')
            ->assertJsonPath('currency', 'EGP')
            ->assertJsonPath('items.0.product_name', 'كباب مشوي')
            ->assertJsonPath('items.0.quantity', 2)
            ->assertJsonPath('items.0.line_total', '380.00');

        $this->assertNotEmpty($response->json('order_number'));
        $this->assertDatabaseHas('orders', ['total' => 415.00, 'status' => 'pending']);
    }

    public function test_order_creation_requires_customer_name(): void
    {
        $this->postJson('/api/orders/', $this->payload(['customer_name' => '']))
            ->assertStatus(400)
            ->assertJsonStructure(['customer_name']);
    }

    public function test_order_creation_rejects_unavailable_product(): void
    {
        $this->product->update(['is_available' => false]);

        $this->postJson('/api/orders/', $this->payload())
            ->assertStatus(400)
            ->assertJsonStructure(['items.0.product_id']);
    }

    public function test_order_creation_enforces_delivery_address(): void
    {
        $this->postJson('/api/orders/', $this->payload(['address' => '', 'area' => '']))
            ->assertStatus(400)
            ->assertJsonStructure(['address']);
    }

    public function test_created_order_can_be_tracked(): void
    {
        $orderNumber = $this->postJson('/api/orders/', $this->payload())
            ->assertCreated()
            ->json('order_number');

        $this->getJson("/api/orders/{$orderNumber}/track/")
            ->assertOk()
            ->assertJsonPath('order_number', $orderNumber)
            ->assertJsonPath('status', 'pending');
    }

    public function test_tracking_unknown_order_returns_404(): void
    {
        $this->getJson('/api/orders/00000000-0000-0000-0000-000000000000/track/')
            ->assertNotFound();
    }
}
