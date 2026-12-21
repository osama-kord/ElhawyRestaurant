<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->uuid('order_number')->unique();
            $table->string('customer_name', 80);
            $table->string('phone', 20);
            $table->string('email', 254)->default('');
            $table->string('address', 250)->default('');
            $table->string('area', 100)->default('');
            $table->string('notes', 500)->default('');
            $table->unsignedBigInteger('branch_id')->nullable();
            $table->string('fulfillment_type', 12)->default('delivery');
            $table->string('payment_method', 20)->default('cash');
            $table->string('payment_status', 16)->default('not_required')->index();
            $table->decimal('subtotal', 12, 2)->default(0);
            $table->decimal('delivery_fee', 10, 2)->default(0);
            $table->decimal('total', 12, 2)->default(0);
            $table->string('status', 16)->default('pending')->index();
            $table->timestamp('created_at')->nullable()->index();

            $table->foreign('branch_id')->references('id')->on('branches')->nullOnDelete();
        });

        DB::statement('ALTER TABLE orders ADD CONSTRAINT elhawy_order_subtotal_nonnegative CHECK (subtotal >= 0)');
        DB::statement('ALTER TABLE orders ADD CONSTRAINT elhawy_order_delivery_nonnegative CHECK (delivery_fee >= 0)');
        DB::statement('ALTER TABLE orders ADD CONSTRAINT elhawy_order_total_nonnegative CHECK (total >= 0)');
        DB::statement("ALTER TABLE orders ADD CONSTRAINT elhawy_order_valid_fulfillment CHECK (fulfillment_type IN ('delivery','pickup'))");
        DB::statement("ALTER TABLE orders ADD CONSTRAINT elhawy_order_valid_payment CHECK (payment_method IN ('cash','card_on_delivery','paymob'))");
        DB::statement("ALTER TABLE orders ADD CONSTRAINT elhawy_order_valid_payment_status CHECK (payment_status IN ('not_required','pending','paid','failed','refunded'))");
        DB::statement("ALTER TABLE orders ADD CONSTRAINT elhawy_order_valid_status CHECK (status IN ('pending','confirmed','preparing','on_the_way','completed','cancelled'))");
        DB::statement('CREATE INDEX elhawy_order_status_created_idx ON orders (status, created_at DESC)');
        DB::statement('CREATE INDEX elhawy_order_phone_created_idx ON orders (phone, created_at DESC)');
    }

    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
