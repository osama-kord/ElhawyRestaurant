<?php

namespace App\Http\Requests;

use App\Models\Branch;
use App\Models\Product;
use App\Models\RestaurantSettings;
use App\Rules\ArabicName;
use App\Rules\PhoneNumber;
use App\Support\Money;
use App\Support\Phone;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * Mirror of restaurant.serializers.OrderCreateSerializer validation.
 */
class OrderCreateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('phone')) {
            $this->merge(['phone' => Phone::normalize((string) $this->input('phone'))]);
        }
    }

    public function rules(): array
    {
        return [
            'customer_name' => ['required', 'string', 'min:2', 'max:80', new ArabicName],
            'phone' => ['required', 'string', 'max:20', new PhoneNumber],
            'email' => ['nullable', 'email', 'max:120'],
            'address' => ['nullable', 'string', 'max:250'],
            'area' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:500'],
            'branch' => ['nullable', 'integer', 'exists:branches,id'],
            'fulfillment_type' => ['sometimes', 'in:delivery,pickup'],
            'payment_method' => ['sometimes', 'in:cash,card_on_delivery,paymob'],
            'items' => ['required', 'array', 'min:1', 'max:50'],
            'items.*.product_id' => ['required', 'integer', 'min:1'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100'],
        ];
    }

    public function messages(): array
    {
        return [
            'customer_name.required' => 'اسم العميل مطلوب.',
            'customer_name.min' => 'اسم العميل قصير جدًا.',
            'customer_name.max' => 'اسم العميل طويل جدًا.',
            'phone.required' => 'رقم الهاتف مطلوب.',
            'phone.max' => 'رقم الهاتف طويل جدًا.',
            'email.email' => 'أدخل بريدًا إلكترونيًا صحيحًا.',
            'email.max' => 'البريد الإلكتروني طويل جدًا.',
            'address.max' => 'العنوان يجب ألا يتجاوز 250 حرفًا.',
            'area.max' => 'اسم المنطقة يجب ألا يتجاوز 100 حرف.',
            'notes.max' => 'الملاحظات يجب ألا تتجاوز 500 حرف.',
            'branch.exists' => 'الفرع المختار غير موجود.',
            'branch.integer' => 'اختر فرعًا صحيحًا.',
            'fulfillment_type.in' => 'اختر التوصيل أو الاستلام من الفرع.',
            'payment_method.in' => 'اختر الدفع نقدًا أو بالبطاقة عند الاستلام أو الدفع أونلاين.',
            'items.required' => 'أضف صنفًا واحدًا على الأقل إلى الطلب.',
            'items.array' => 'يجب إرسال الأصناف كقائمة.',
            'items.min' => 'أضف صنفًا واحدًا على الأقل إلى الطلب.',
            'items.max' => 'يمكن طلب 50 صنفًا مختلفًا كحد أقصى.',
            'items.*.product_id.required' => 'معرّف الصنف مطلوب.',
            'items.*.product_id.integer' => 'معرّف الصنف يجب أن يكون عددًا صحيحًا.',
            'items.*.product_id.min' => 'معرّف الصنف غير صالح.',
            'items.*.quantity.required' => 'الكمية مطلوبة.',
            'items.*.quantity.integer' => 'الكمية يجب أن تكون عددًا صحيحًا.',
            'items.*.quantity.min' => 'يجب أن تكون الكمية 1 على الأقل.',
            'items.*.quantity.max' => 'الحد الأقصى للكمية هو 100.',
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            $this->validateBusinessRules($validator);
        });
    }

    private function validateBusinessRules(Validator $validator): void
    {
        $name = trim((string) $this->input('customer_name', ''));
        if (preg_match('/[0-9]/', $name)) {
            $validator->errors()->add('customer_name', 'اسم العميل يجب ألا يحتوي على أرقام.');
        }

        $address = trim((string) $this->input('address', ''));
        if ($address !== '' && mb_strlen($address) < 8) {
            $validator->errors()->add('address', 'اكتب عنوان توصيل واضحًا من 8 أحرف على الأقل.');
        }

        $area = trim((string) $this->input('area', ''));
        if ($area !== '' && mb_strlen($area) < 2) {
            $validator->errors()->add('area', 'اسم المنطقة قصير جدًا.');
        }

        $fulfillment = (string) $this->input('fulfillment_type', 'delivery');
        $branchId = $this->input('branch');

        if ($branchId !== null && $branchId !== '') {
            $branch = Branch::query()->find((int) $branchId);
            if ($branch !== null && ! $branch->is_active) {
                $validator->errors()->add('branch', 'هذا الفرع غير متاح حاليًا.');
            }
        }

        if ($fulfillment === 'delivery') {
            if ($address === '') {
                $validator->errors()->add('address', 'عنوان التوصيل مطلوب.');
            }
            if ($area === '') {
                $validator->errors()->add('area', 'المنطقة مطلوبة لخدمة التوصيل.');
            }
        } elseif ($branchId === null || $branchId === '') {
            $validator->errors()->add('branch', 'اختر فرعًا لاستلام الطلب.');
        }

        $items = $this->input('items', []);
        if (! is_array($items) || $items === []) {
            return;
        }

        $productIds = array_map(fn ($item) => (int) $item['product_id'], $items);
        $active = Product::query()
            ->with('category')
            ->whereIn('id', $productIds)
            ->get()
            ->filter(fn (Product $product) => $product->is_available
                && $product->is_active
                && $product->category !== null
                && $product->category->is_active)
            ->keyBy('id');

        $hasErrors = false;
        foreach ($items as $index => $item) {
            if (! $active->has((int) $item['product_id'])) {
                $validator->errors()->add(
                    "items.{$index}.product_id",
                    'هذا الصنف غير موجود أو غير متاح حاليًا.',
                );
                $hasErrors = true;
            }
        }
        if ($hasErrors) {
            return;
        }

        $merged = [];
        foreach ($items as $item) {
            $productId = (int) $item['product_id'];
            $merged[$productId] = ($merged[$productId] ?? 0) + (int) $item['quantity'];
        }
        foreach ($items as $index => $item) {
            if ($merged[(int) $item['product_id']] > 100) {
                $validator->errors()->add(
                    "items.{$index}.quantity",
                    'الحد الأقصى للكمية الإجمالية للصنف الواحد هو 100.',
                );
                $hasErrors = true;
            }
        }
        if ($hasErrors) {
            return;
        }

        $subtotal = 0.0;
        foreach ($merged as $productId => $quantity) {
            $subtotal += (float) $active[$productId]->price * $quantity;
        }

        $settings = RestaurantSettings::getSolo();
        if ($subtotal < (float) $settings->minimum_order) {
            $validator->errors()->add('items', sprintf(
                'الحد الأدنى للطلب %s، وقيمة أصنافك %s.',
                Money::format($settings->minimum_order, (string) $settings->currency),
                Money::format($subtotal, (string) $settings->currency),
            ));
        }
    }
}
