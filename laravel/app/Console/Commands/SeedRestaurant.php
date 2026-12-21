<?php

namespace App\Console\Commands;

use App\Models\Branch;
use App\Models\Category;
use App\Models\Product;
use App\Models\RestaurantSettings;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Port of restaurant.management.commands.seed_restaurant.
 *
 * Idempotent: it creates or updates the original Elhawy content (settings,
 * categories, products, branches) and, on a fresh Laravel database, also
 * carries the existing Django dashboard account over so the same credentials
 * keep working (its pbkdf2 hash is verified by App\Support\DjangoHash).
 */
class SeedRestaurant extends Command
{
    protected $signature = 'seed_restaurant';

    protected $description = 'إنشاء أو تحديث محتوى مطعم الحاوي الأصلي بشكل آمن للتكرار.';

    public function handle(): int
    {
        $counts = ['settings' => 0, 'categories' => 0, 'products' => 0, 'branches' => 0];

        DB::transaction(function () use (&$counts): void {
            $settings = RestaurantSettings::query()->updateOrCreate(['id' => 1], [
                'name' => 'مطعم الحاوي',
                'tagline' => 'نكهة النار وضيافة البيت',
                'phone' => '01000000000',
                'whatsapp' => '01000000000',
                'address' => 'القاهرة، مصر — عنوان وبيانات تواصل تجريبية',
                'opening_hours' => [
                    'daily' => '12:00 م – 2:00 ص',
                    'friday' => '12:00 م – 3:00 ص',
                    'note' => 'مواعيد تجريبية',
                ],
                'delivery_fee' => 35.00,
                'minimum_order' => 150.00,
                'currency' => 'EGP',
            ]);
            $counts['settings'] = (int) $settings->wasRecentlyCreated;

            $categories = [];
            foreach ($this->categories() as $data) {
                $category = Category::query()->updateOrCreate(
                    ['slug' => $data['slug']],
                    [
                        'name' => $data['name'],
                        'description' => $data['description'],
                        'icon' => $data['icon'],
                        'order' => $data['order'],
                        'is_active' => true,
                        'image' => 'categories/'.$data['slug'].'.webp',
                    ],
                );
                $categories[$category->slug] = $category;
                $counts['categories'] += (int) $category->wasRecentlyCreated;
            }

            foreach ($this->products() as $data) {
                $categorySlug = $data['category'];
                unset($data['category']);

                $product = Product::query()->updateOrCreate(
                    ['slug' => $data['slug']],
                    $data + [
                        'category_id' => $categories[$categorySlug]->id,
                        'image' => 'products/'.$data['slug'].'.webp',
                        'is_active' => true,
                        'is_available' => true,
                    ],
                );
                $counts['products'] += (int) $product->wasRecentlyCreated;
            }

            foreach ($this->branches() as $data) {
                $branch = Branch::query()->updateOrCreate(
                    ['slug' => $data['slug']],
                    $data + [
                        'map_url' => 'https://www.google.com/maps/search/?api=1&query='.
                            $data['latitude'].','.$data['longitude'],
                        'opening_hours' => [
                            'daily' => '12:00 م – 2:00 ص',
                            'note' => 'مواعيد وبيانات تجريبية',
                        ],
                        'image' => 'branches/'.$data['slug'].'.webp',
                        'is_active' => true,
                    ],
                );
                $counts['branches'] += (int) $branch->wasRecentlyCreated;
            }
        });

        $this->info(sprintf(
            'تم تجهيز محتوى الحاوي: %d إعدادات جديدة، %d أقسام جديدة، %d أصناف جديدة، %d فروع جديدة.',
            $counts['settings'],
            $counts['categories'],
            $counts['products'],
            $counts['branches'],
        ));

        $this->syncDashboardAccount();

        $this->line('ملاحظة: الصور الحالية صور تجريبية مرخّصة؛ استبدلها بصور العميل الأصلية قبل النشر.');

        return self::SUCCESS;
    }

    /**
     * Carry the Django dashboard account into the Laravel users table.
     */
    private function syncDashboardAccount(): void
    {
        if (User::query()->exists()) {
            $this->line('• يوجد مستخدمون بالفعل، تم تخطي نقل حساب لوحة التحكم.');

            return;
        }

        if (! Schema::hasTable('auth_user')) {
            $this->warn('• لا يوجد جدول حساب قديم؛ أنشئ حساب لوحة التحكم يدويًا.');

            return;
        }

        $legacy = DB::table('auth_user')->orderByDesc('is_superuser')->orderBy('id')->first();

        if ($legacy === null) {
            $this->warn('• لا يوجد حساب قديم؛ أنشئ حساب لوحة التحكم يدويًا.');

            return;
        }

        $fullName = trim(((string) ($legacy->first_name ?? '')).' '.((string) ($legacy->last_name ?? '')));

        // Raw insert so the "hashed" cast never rewrites the Django pbkdf2 hash.
        DB::table('users')->insert([
            'username' => (string) $legacy->username,
            'name' => $fullName !== '' ? $fullName : (string) $legacy->username,
            'email' => (string) ($legacy->email ?: $legacy->username.'@elhawy.local'),
            'password' => (string) $legacy->password,
            'is_staff' => (bool) $legacy->is_staff,
            'is_superuser' => (bool) $legacy->is_superuser,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->info(sprintf('• تم نقل حساب لوحة التحكم «%s» بنفس كلمة المرور القديمة.', $legacy->username));
    }

    /**
     * @return array<int, array{name: string, slug: string, description: string, icon: string, order: int}>
     */
    private function categories(): array
    {
        return [
            ['name' => 'المشويات', 'slug' => 'grills', 'description' => 'مشويات طازجة على الفحم بتوابل الحاوي.', 'icon' => 'flame', 'order' => 1],
            ['name' => 'السندوتشات', 'slug' => 'sandwiches', 'description' => 'سندوتشات مشوية وخبز طازج وصلصات مميزة.', 'icon' => 'sandwich', 'order' => 2],
            ['name' => 'الوجبات', 'slug' => 'meals', 'description' => 'وجبات متكاملة للعشاء والعزائم.', 'icon' => 'meal', 'order' => 3],
            ['name' => 'الفطائر', 'slug' => 'pies', 'description' => 'فطائر فرن بحشوات أصلية تُحضّر عند الطلب.', 'icon' => 'pie', 'order' => 4],
            ['name' => 'الأطباق الجانبية', 'slug' => 'sides', 'description' => 'أطباق وسلطات ترافق المشاوي والوجبات.', 'icon' => 'salad', 'order' => 5],
            ['name' => 'المشروبات', 'slug' => 'drinks', 'description' => 'مشروبات باردة وساخنة تقدّم مع وجبتك.', 'icon' => 'drink', 'order' => 6],
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function products(): array
    {
        return [
            ['name' => 'كباب مشوي', 'slug' => 'kebab-mashwi', 'category' => 'grills', 'description' => 'كباب لحم بقري متبّل يُشوى على الفحم.', 'long_description' => 'قطع لحم بقري متوسطة الدهن متبلة بالبصل والبهارات، تُشوى على الفحم وتُقدّم مع الخبز والطحينة.', 'price' => '190.00', 'old_price' => null, 'is_featured' => true, 'is_popular' => true, 'preparation_minutes' => 25, 'calories' => 620, 'tags' => ['كباب', 'لحم', 'مشويات'], 'order' => 1],
            ['name' => 'شيش طاووق', 'slug' => 'shish-tawook', 'category' => 'grills', 'description' => 'أسياخ دجاج بالزبادي والليمون.', 'long_description' => 'مكعبات دجاج متبلة بالزبادي والليمون والثوم، مشوية على الفحم مع الخضار والثومية.', 'price' => '165.00', 'old_price' => null, 'is_featured' => true, 'is_popular' => true, 'preparation_minutes' => 22, 'calories' => 480, 'tags' => ['طاووق', 'دجاج', 'مشويات'], 'order' => 2],
            ['name' => 'ريش ضاني', 'slug' => 'rayesh-dag', 'category' => 'grills', 'description' => 'ريش ضاني طرية بتوابل الحاوي.', 'long_description' => 'ريش ضاني متبلة بإبرة الراعي والكمون والفلفل، تُشوى ببطء للحفاظ على عصارتها.', 'price' => '390.00', 'old_price' => null, 'is_featured' => true, 'is_popular' => false, 'preparation_minutes' => 35, 'calories' => 850, 'tags' => ['ريش', 'ضاني', 'مشويات'], 'order' => 3],
            ['name' => 'كفتة مشوية', 'slug' => 'kofta-mashwiya', 'category' => 'grills', 'description' => 'كفتة لحم مع بقدونس وبصل.', 'long_description' => 'كفتة لحم بقري مفروم مع بقدونس وبصل وتوابل، مشوية على الفحم وتقدّم مع سلطة الطحينة.', 'price' => '140.00', 'old_price' => '150.00', 'is_featured' => false, 'is_popular' => true, 'preparation_minutes' => 20, 'calories' => 540, 'tags' => ['كفتة', 'لحم', 'مشويات'], 'order' => 4],
            ['name' => 'ساندوتش كباب', 'slug' => 'kebab-sandwich', 'category' => 'sandwiches', 'description' => 'كباب مشوي في خبز بالطحينة.', 'long_description' => 'خبز دافئ محمص، كباب بقري مشوي، طحينة وطماطم وبقدونس مع مخلل خفيف.', 'price' => '95.00', 'old_price' => null, 'is_featured' => false, 'is_popular' => true, 'preparation_minutes' => 12, 'calories' => 520, 'tags' => ['ساندوتش', 'كباب', 'غداء'], 'order' => 1],
            ['name' => 'ساندوتش شيش طاووق', 'slug' => 'tawook-sandwich', 'category' => 'sandwiches', 'description' => 'طاووق مشوي مع ثومية وبطاطس.', 'long_description' => 'شيش طاووق متبلة ومشوية داخل خبز طازج مع ثومية وبطاطس ذهبية.', 'price' => '90.00', 'old_price' => '100.00', 'is_featured' => true, 'is_popular' => true, 'preparation_minutes' => 12, 'calories' => 490, 'tags' => ['ساندوتش', 'طاووق', 'دجاج'], 'order' => 2],
            ['name' => 'نصف فرخة متبلة', 'slug' => 'half-marinated-chicken', 'category' => 'meals', 'description' => 'نصف فرخة متبلة ومشوية مع الأرز.', 'long_description' => 'نصف فرخة متبلة بالثوم والليمون، مشوية على الفحم وتقدّم مع أرز بالشعيرية وسلطة.', 'price' => '145.00', 'old_price' => null, 'is_featured' => true, 'is_popular' => true, 'preparation_minutes' => 30, 'calories' => 780, 'tags' => ['فرخة', 'وجبة', 'دجاج'], 'order' => 1],
            ['name' => 'وجبة مشاوي مشكلة', 'slug' => 'mixed-grill-plate', 'category' => 'meals', 'description' => 'تشكيلة مشاوي لشخصين مع الأطباق الجانبية.', 'long_description' => 'كباب وكفتة وشيش طاووق وريش مع أرز بالشعيرية وطحينة وسلطة طازجة.', 'price' => '285.00', 'old_price' => '320.00', 'is_featured' => true, 'is_popular' => true, 'preparation_minutes' => 35, 'calories' => 1250, 'tags' => ['مشاوي', 'وجبة', 'لشخصين'], 'order' => 2],
            ['name' => 'فرخة مشوية بالثوم', 'slug' => 'garlic-roast-chicken', 'category' => 'meals', 'description' => 'فرخة كاملة بالثوم والبهارات.', 'long_description' => 'فرخة كاملة متبلة بالثوم والليمون والأعشاب، مشوية في الفرن مع بطاطس بالفرن.', 'price' => '160.00', 'old_price' => null, 'is_featured' => false, 'is_popular' => false, 'preparation_minutes' => 40, 'calories' => 1050, 'tags' => ['فرخة', 'ثوم', 'فرن'], 'order' => 3],
            ['name' => 'فطيرة مشيش لحمة', 'slug' => 'mishy-meat-pie', 'category' => 'pies', 'description' => 'عجينة رقيقة بحشوة لحمة ومشيس.', 'long_description' => 'فطيرة فرن محشوة بلحمة بقري متبلة وجبنة مشيس، تُخبز حتى يصبح سطحها ذهبيًا.', 'price' => '85.00', 'old_price' => null, 'is_featured' => true, 'is_popular' => true, 'preparation_minutes' => 18, 'calories' => 430, 'tags' => ['فطيرة', 'مشيس', 'لحمة'], 'order' => 1],
            ['name' => 'فطيرة جبنة وأعشاب', 'slug' => 'cheese-herb-pie', 'category' => 'pies', 'description' => 'فطيرة جبنة ذائبة بأعشاب عطرية.', 'long_description' => 'عجين فرن هش بحشوة جبنة موتزاريلا وشيدر مع بقدونس ونعناع مجفف.', 'price' => '75.00', 'old_price' => null, 'is_featured' => false, 'is_popular' => false, 'preparation_minutes' => 18, 'calories' => 390, 'tags' => ['فطيرة', 'جبنة', 'أعشاب'], 'order' => 2],
            ['name' => 'أرز بالشعيرية', 'slug' => 'vermicelli-rice', 'category' => 'sides', 'description' => 'أرز مصري محمّص بالشعيرية.', 'long_description' => 'أرز قصير الحبة محمّس مع شعيرية ذهبية ومرق خفيف، طبق جانبي لكل المشاوي.', 'price' => '45.00', 'old_price' => null, 'is_featured' => false, 'is_popular' => true, 'preparation_minutes' => 10, 'calories' => 310, 'tags' => ['أرز', 'شعيرية', 'جانبي'], 'order' => 1],
            ['name' => 'سلطة طحينة', 'slug' => 'tahini-salad', 'category' => 'sides', 'description' => 'خضروات طازجة بصوص طحينة وليمون.', 'long_description' => 'خس وطماطم وخيار وفجل مع صوص طحينة بالليمون والثوم، تُحضّر طازجة.', 'price' => '45.00', 'old_price' => null, 'is_featured' => false, 'is_popular' => true, 'preparation_minutes' => 8, 'calories' => 180, 'tags' => ['سلطة', 'طحينة', 'طازج'], 'order' => 2],
            ['name' => 'مشروب غازي', 'slug' => 'soft-drink', 'category' => 'drinks', 'description' => 'مشروب غازي بارد حسب المتوفر.', 'long_description' => 'عبوة مشروب غازي باردة تقدم مع الوجبة، والنوع حسب توفر الفرع.', 'price' => '45.00', 'old_price' => null, 'is_featured' => false, 'is_popular' => true, 'preparation_minutes' => 2, 'calories' => 140, 'tags' => ['غازي', 'بارد', 'مشروب'], 'order' => 1],
            ['name' => 'عصير برتقال طازج', 'slug' => 'fresh-orange-juice', 'category' => 'drinks', 'description' => 'برتقال طازج يُعصر عند الطلب.', 'long_description' => 'عصير برتقال طبيعي بدون سكر مضاف، يحضّر عند الطلب من ثمار طازجة.', 'price' => '60.00', 'old_price' => null, 'is_featured' => true, 'is_popular' => false, 'preparation_minutes' => 5, 'calories' => 120, 'tags' => ['برتقال', 'طازج', 'عصير'], 'order' => 2],
            ['name' => 'شاي بالنعناع', 'slug' => 'mint-tea', 'category' => 'drinks', 'description' => 'شاي ساخن بنعناع طازج.', 'long_description' => 'شاي أسود مع نعناع طازج، يحضّر ساخنًا ويقدّم في كوب مناسب.', 'price' => '45.00', 'old_price' => null, 'is_featured' => false, 'is_popular' => false, 'preparation_minutes' => 5, 'calories' => 45, 'tags' => ['شاي', 'نعناع', 'ساخن'], 'order' => 3],
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function branches(): array
    {
        return [
            ['name' => 'الحاوي مدينة نصر', 'slug' => 'nasr-city', 'address' => 'شارع عباس العقاد، مدينة نصر، القاهرة — بيانات تجريبية', 'phone' => '01000000000', 'latitude' => '30.056100', 'longitude' => '31.330000', 'order' => 1],
            ['name' => 'الحاوي سموحة', 'slug' => 'smouha', 'address' => 'شارع فوزي معاذ، سموحة، الإسكندرية — بيانات تجريبية', 'phone' => '01000000000', 'latitude' => '31.215600', 'longitude' => '29.945700', 'order' => 2],
            ['name' => 'الحاوي الشيخ زايد', 'slug' => 'sheikh-zayed', 'address' => 'الحي الأول، الشيخ زايد، الجيزة — بيانات تجريبية', 'phone' => '01000000000', 'latitude' => '30.044400', 'longitude' => '31.001000', 'order' => 3],
        ];
    }
}
