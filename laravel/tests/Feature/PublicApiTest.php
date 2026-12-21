<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Category;
use App\Models\Product;
use App\Models\RestaurantSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PublicApiTest extends TestCase
{
    use RefreshDatabase;

    private Category $category;

    private Product $product;

    private Branch $branch;

    protected function setUp(): void
    {
        parent::setUp();

        RestaurantSettings::getSolo()->update([
            'name' => 'مطعم الحاوي',
            'delivery_fee' => 35,
            'minimum_order' => 100,
            'currency' => 'EGP',
        ]);

        $this->category = Category::query()->create([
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
            'category_id' => $this->category->id,
            'price' => 190,
            'is_featured' => true,
            'is_popular' => false,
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

    public function test_health_endpoint_returns_ok(): void
    {
        $this->getJson('/api/health/')
            ->assertOk()
            ->assertJson(['status' => 'ok']);
    }

    public function test_settings_endpoint_returns_singleton(): void
    {
        $this->getJson('/api/settings/')
            ->assertOk()
            ->assertJsonPath('name', 'مطعم الحاوي')
            ->assertJsonPath('currency', 'EGP');
    }

    public function test_settings_endpoint_works_without_trailing_slash(): void
    {
        $this->getJson('/api/settings')
            ->assertOk()
            ->assertJsonPath('name', 'مطعم الحاوي');
    }

    public function test_categories_endpoint_lists_categories(): void
    {
        $response = $this->getJson('/api/categories/')->assertOk();

        $this->assertSame('المشويات', $response->json('0.name'));
        $this->assertSame('grills', $response->json('0.slug'));
    }

    public function test_products_endpoint_lists_products(): void
    {
        $response = $this->getJson('/api/products/')->assertOk();

        $this->assertSame('kebab-mashwi', $response->json('0.slug'));
        $this->assertSame('190.00', $response->json('0.price'));
        $this->assertSame('المشويات', $response->json('0.category_name'));
    }

    public function test_products_endpoint_supports_featured_filter(): void
    {
        Product::query()->create([
            'name' => 'أرز بالشعرية',
            'slug' => 'vermicelli-rice',
            'order' => 2,
            'is_active' => true,
            'category_id' => $this->category->id,
            'price' => 45,
            'is_featured' => false,
            'is_available' => true,
        ]);

        $response = $this->getJson('/api/products/?featured=true')->assertOk();

        $this->assertCount(1, $response->json());
        $this->assertSame('kebab-mashwi', $response->json('0.slug'));
    }

    public function test_product_endpoint_returns_single_product_by_slug(): void
    {
        $this->getJson('/api/products/kebab-mashwi/')
            ->assertOk()
            ->assertJsonPath('slug', 'kebab-mashwi')
            ->assertJsonPath('category_slug', 'grills');
    }

    public function test_product_endpoint_returns_404_for_unknown_slug(): void
    {
        $this->getJson('/api/products/does-not-exist/')
            ->assertNotFound()
            ->assertJson(['detail' => 'العنصر المطلوب غير موجود.']);
    }

    public function test_branches_endpoint_lists_branches(): void
    {
        $response = $this->getJson('/api/branches/')->assertOk();

        $this->assertSame('الحاوي مدينة نصر', $response->json('0.name'));
    }
}
