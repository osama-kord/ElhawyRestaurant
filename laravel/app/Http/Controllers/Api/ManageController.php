<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ManageBranchResource;
use App\Http\Resources\ManageProductResource;
use App\Http\Resources\OrderDetailResource;
use App\Http\Resources\SettingsResource;
use App\Models\Branch;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\RestaurantSettings;
use App\Rules\ArabicName;
use App\Rules\PhoneNumber;
use App\Services\OrderStatusService;
use App\Support\Money;
use App\Support\Phone;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

/**
 * Mirror of restaurant.views_manage dashboard endpoints.
 */
class ManageController extends Controller
{
    public function orders(Request $request): JsonResponse
    {
        $query = Order::query()->with(['branch', 'items']);

        $status = trim((string) $request->query('status', ''));
        if ($status !== '') {
            $query->where('status', $status);
        }

        $search = trim((string) $request->query('search', ''));
        if ($search !== '') {
            $like = '%'.$this->escapeLike($search).'%';
            $query->where(function (Builder $builder) use ($like): void {
                $builder->whereRaw('order_number::text ILIKE ?', [$like])
                    ->orWhere('customer_name', 'ilike', $like)
                    ->orWhere('phone', 'ilike', $like);
            });
        }

        $perPage = max(1, min((int) $request->query('page_size', 20), 100));

        $paginator = $query->orderByDesc('created_at')->paginate($perPage)->withQueryString();

        return response()->json([
            'count' => $paginator->total(),
            'next' => $paginator->nextPageUrl(),
            'previous' => $paginator->previousPageUrl(),
            'results' => OrderDetailResource::collection($paginator->items()),
        ]);
    }

    public function order(string $orderNumber): JsonResponse
    {
        abort_unless(Str::isUuid($orderNumber), 404);

        $order = Order::query()
            ->with(['branch', 'items'])
            ->where('order_number', $orderNumber)
            ->firstOrFail();

        return response()->json(OrderDetailResource::make($order));
    }

    public function updateStatus(Request $request, string $orderNumber, OrderStatusService $service): JsonResponse
    {
        abort_unless(Str::isUuid($orderNumber), 404);

        $order = Order::query()->where('order_number', $orderNumber)->firstOrFail();

        Validator::make($request->all(), [
            'status' => ['required', 'in:'.implode(',', array_keys(Order::STATUS_CHOICES))],
        ], [
            'status.required' => 'حالة الطلب مطلوبة.',
            'status.in' => 'اختر حالة صحيحة للطلب.',
        ])->validate();

        try {
            $service->transition($order, (string) $request->input('status'));
        } catch (InvalidArgumentException) {
            return response()->json(['detail' => 'لا يمكن نقل الطلب إلى هذه الحالة الآن.'], 400);
        }

        $order = Order::query()
            ->with(['branch', 'items'])
            ->where('order_number', $orderNumber)
            ->firstOrFail();

        return response()->json(OrderDetailResource::make($order));
    }

    public function products(): JsonResponse
    {
        $products = Product::query()
            ->with('category')
            ->orderBy('order')
            ->orderBy('name')
            ->get();

        return response()->json(ManageProductResource::collection($products));
    }

    public function updateProduct(Request $request, int $id): JsonResponse
    {
        $product = Product::query()->findOrFail($id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'price' => ['sometimes', 'numeric', 'min:0.01'],
            'is_available' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'is_featured' => ['sometimes', 'boolean'],
            'is_popular' => ['sometimes', 'boolean'],
            'description' => ['sometimes', 'string'],
        ], [
            'price.min' => 'سعر الصنف يجب أن يكون أكبر من صفر.',
            'price.numeric' => 'سعر الصنف يجب أن يكون رقمًا.',
        ]);

        if (array_key_exists('price', $data)
            && $product->old_price !== null
            && (float) $data['price'] > (float) $product->old_price) {
            throw ValidationException::withMessages([
                'price' => 'السعر الجديد أعلى من السعر القديم المعروض؛ عدّل السعر القديم أولًا.',
            ]);
        }

        $product->fill($data)->save();

        return response()->json([
            'name' => $product->name,
            'price' => $product->price,
            'is_available' => $product->is_available,
            'is_active' => $product->is_active,
            'is_featured' => $product->is_featured,
            'is_popular' => $product->is_popular,
            'description' => $product->description,
        ]);
    }

    public function settings(): JsonResponse
    {
        return response()->json(SettingsResource::make(RestaurantSettings::getSolo()));
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $settings = RestaurantSettings::getSolo();

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120', new ArabicName],
            'tagline' => ['sometimes', 'string', 'max:200'],
            'phone' => ['sometimes', 'string', 'max:20', new PhoneNumber],
            'whatsapp' => ['sometimes', 'string', 'max:20', new PhoneNumber],
            'address' => ['sometimes', 'string', 'max:250'],
            'opening_hours' => ['sometimes', $this->openingHoursRule()],
            'delivery_fee' => ['sometimes', 'numeric', 'min:0'],
            'minimum_order' => ['sometimes', 'numeric', 'min:0.01'],
            'currency' => ['sometimes', 'string', 'max:3'],
        ], [
            'delivery_fee.min' => 'رسوم التوصيل لا يمكن أن تكون بالسالب.',
            'minimum_order.min' => 'الحد الأدنى للطلب يجب أن يكون أكبر من صفر.',
            'currency.max' => 'رمز العملة يجب ألا يتجاوز 3 أحرف.',
        ]);

        if (array_key_exists('phone', $data)) {
            $data['phone'] = Phone::normalize($data['phone']);
        }
        if (array_key_exists('whatsapp', $data)) {
            $data['whatsapp'] = Phone::normalize($data['whatsapp']);
        }

        $settings->fill($data)->save();

        return response()->json(SettingsResource::make($settings));
    }

    public function branches(): JsonResponse
    {
        $branches = Branch::query()->orderBy('order')->orderBy('name')->get();

        return response()->json(ManageBranchResource::collection($branches));
    }

    public function updateBranch(Request $request, int $id): JsonResponse
    {
        $branch = Branch::query()->findOrFail($id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'address' => ['sometimes', 'string', 'max:250'],
            'phone' => ['sometimes', 'string', 'max:20', new PhoneNumber],
            'is_active' => ['sometimes', 'boolean'],
            'order' => ['sometimes', 'integer', 'min:0'],
        ]);

        $branch->fill($data)->save();

        return response()->json([
            'name' => $branch->name,
            'address' => $branch->address,
            'phone' => $branch->phone,
            'is_active' => $branch->is_active,
            'order' => $branch->order,
        ]);
    }

    public function stats(): JsonResponse
    {
        $settings = RestaurantSettings::getSolo();
        $today = Carbon::now()->toDateString();
        $weekStart = Carbon::now()->startOfDay()->subDays(6);

        $active = fn () => Order::query()->where('status', '!=', 'cancelled');

        $todayQuery = $active()->whereDate('created_at', $today);
        $todayOrders = (clone $todayQuery)->count();
        $todayRevenue = (clone $todayQuery)->sum('total');

        $totalOrders = $active()->count();
        $totalRevenue = $active()->sum('total');

        $statusCounts = array_fill_keys(array_keys(Order::STATUS_CHOICES), 0);
        foreach (Order::query()->selectRaw('status, COUNT(*) as aggregate')->groupBy('status')->get() as $row) {
            if (array_key_exists($row->status, $statusCounts)) {
                $statusCounts[$row->status] = (int) $row->aggregate;
            }
        }

        $daily = [];
        for ($offset = 0; $offset < 7; $offset++) {
            $date = $weekStart->copy()->addDays($offset)->toDateString();
            $daily[$date] = ['date' => $date, 'orders' => 0, 'revenue' => Money::quantize(0)];
        }
        $rows = $active()
            ->where('created_at', '>=', $weekStart->toDateTimeString())
            ->selectRaw('DATE(created_at) as day, COUNT(*) as orders, SUM(total) as revenue')
            ->groupBy('day')
            ->get();
        foreach ($rows as $row) {
            $day = substr((string) $row->day, 0, 10);
            if (array_key_exists($day, $daily)) {
                $daily[$day]['orders'] = (int) $row->orders;
                $daily[$day]['revenue'] = Money::quantize($row->revenue);
            }
        }

        $topProducts = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.status', '!=', 'cancelled')
            ->selectRaw('order_items.product_name as name, SUM(order_items.quantity) as quantity, SUM(order_items.line_total) as revenue')
            ->groupBy('order_items.product_name')
            ->orderByDesc('quantity')
            ->orderByDesc('revenue')
            ->limit(5)
            ->get()
            ->map(fn ($row) => [
                'name' => (string) $row->name,
                'quantity' => (int) $row->quantity,
                'revenue' => Money::quantize($row->revenue),
            ])
            ->all();

        return response()->json([
            'currency' => $settings->currency,
            'today' => [
                'orders' => $todayOrders,
                'revenue' => Money::quantize($todayRevenue),
                'pending' => $statusCounts['pending'],
            ],
            'totals' => [
                'orders' => $totalOrders,
                'revenue' => Money::quantize($totalRevenue),
                'avg_order' => Money::quantize($totalOrders > 0 ? (float) $totalRevenue / $totalOrders : 0),
                'completed' => $statusCounts['completed'],
            ],
            'status_counts' => $statusCounts,
            'daily' => array_values($daily),
            'top_products' => $topProducts,
        ]);
    }

    private function openingHoursRule(): ValidationRule
    {
        return new class implements ValidationRule
        {
            public function validate(string $attribute, mixed $value, \Closure $fail): void
            {
                if ($value !== null && ! is_array($value) && ! is_string($value)) {
                    $fail('مواعيد العمل يجب أن تكون نصًا أو كائنًا منظمًا.');
                }
            }
        };
    }

    private function escapeLike(string $value): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $value);
    }
}
