<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\BranchResource;
use App\Http\Resources\CategoryResource;
use App\Http\Resources\ProductResource;
use App\Http\Resources\SettingsResource;
use App\Models\Branch;
use App\Models\Category;
use App\Models\Product;
use App\Models\RestaurantSettings;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Mirror of restaurant.views public endpoints.
 */
class PublicApiController extends Controller
{
    public function settings(): JsonResponse
    {
        return response()->json(SettingsResource::make(RestaurantSettings::getSolo()));
    }

    public function categories(): JsonResponse
    {
        $categories = Category::query()
            ->where('is_active', true)
            ->withCount(['products as product_count' => fn ($query) => $query->where('is_available', true)])
            ->orderBy('order')
            ->orderBy('name')
            ->get();

        return response()->json(CategoryResource::collection($categories));
    }

    public function products(Request $request): JsonResponse
    {
        $query = Product::query()
            ->with('category')
            ->where('is_active', true)
            ->whereHas('category', fn (Builder $builder) => $builder->where('is_active', true));

        $categorySlug = trim((string) $request->query('category', ''));
        if ($categorySlug !== '') {
            $query->whereHas('category', fn (Builder $builder) => $builder->where('slug', $categorySlug));
        }

        $search = trim((string) $request->query('search', ''));
        if ($search !== '') {
            $like = '%'.$this->escapeLike($search).'%';
            $query->where(function (Builder $builder) use ($like): void {
                $builder->where('name', 'ilike', $like)
                    ->orWhere('description', 'ilike', $like)
                    ->orWhere('long_description', 'ilike', $like)
                    ->orWhereRaw('tags::text ILIKE ?', [$like]);
            });
        }

        foreach ([
            ['is_featured', 'featured'],
            ['is_popular', 'popular'],
            ['is_available', 'available'],
        ] as [$column, $parameter]) {
            $raw = $request->query($parameter);
            if ($raw === null) {
                continue;
            }
            $normalized = strtolower(trim((string) $raw));
            if (in_array($normalized, ['true', '1', 'yes', 'on'], true)) {
                $query->where($column, true);
            } elseif (in_array($normalized, ['false', '0', 'no', 'off'], true)) {
                $query->where($column, false);
            } else {
                throw ValidationException::withMessages([
                    $parameter => 'استخدم true أو false لهذا المرشح.',
                ]);
            }
        }

        $this->applyOrdering($query, $request);

        return response()->json(ProductResource::collection($query->get()));
    }

    public function product(string $slug): JsonResponse
    {
        $product = Product::query()
            ->with('category')
            ->where('is_active', true)
            ->whereHas('category', fn (Builder $builder) => $builder->where('is_active', true))
            ->where('slug', $slug)
            ->firstOrFail();

        return response()->json(ProductResource::make($product));
    }

    public function branches(): JsonResponse
    {
        $branches = Branch::query()
            ->where('is_active', true)
            ->orderBy('order')
            ->orderBy('name')
            ->get();

        return response()->json(BranchResource::collection($branches));
    }

    public function health(): JsonResponse
    {
        try {
            DB::select('SELECT 1');
        } catch (\Throwable) {
            return response()->json([
                'status' => 'error',
                'database' => 'unavailable',
                'service' => 'elhawy-restaurant',
            ], 503);
        }

        return response()->json([
            'status' => 'ok',
            'database' => 'ok',
            'service' => 'elhawy-restaurant',
            'timestamp' => now()->toIso8601String(),
        ]);
    }

    private function applyOrdering(Builder $query, Request $request): void
    {
        $allowed = ['order', 'name', 'price', 'preparation_minutes', 'calories'];
        $ordering = trim((string) $request->query('ordering', ''));
        $fields = $ordering !== '' ? explode(',', $ordering) : ['order', 'name'];

        foreach ($fields as $field) {
            $field = trim($field);
            if ($field === '') {
                continue;
            }
            $direction = str_starts_with($field, '-') ? 'desc' : 'asc';
            $column = ltrim($field, '-');
            if (in_array($column, $allowed, true)) {
                $query->orderBy($column, $direction);
            }
        }
    }

    private function escapeLike(string $value): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $value);
    }
}
