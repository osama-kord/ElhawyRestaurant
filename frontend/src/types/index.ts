export interface ApiList<T> {
  results: T[];
  count?: number;
  next?: string | null;
  previous?: string | null;
}

export type OpeningHours = string | Record<string, string>;

export interface Settings {
  id: number;
  name: string;
  name_en?: string;
  tagline: string;
  tagline_en?: string;
  phone: string;
  whatsapp: string;
  address: string;
  address_en?: string;
  opening_hours: OpeningHours;
  delivery_fee: number | string;
  minimum_order: number | string;
  currency: string;
  online_payment_enabled?: boolean;
  delivery_minutes?: number;
  opens_at?: string;
  closes_at?: string;
  closed_days?: number[];
  has_delivery_zones?: boolean;
  is_accepting_orders?: boolean;
  pause_message?: string;
  pause_message_en?: string;
  status?: StoreStatus;
}

export interface StoreStatus {
  is_open: boolean;
  accepting_orders: boolean;
  closes_at: string | null;
  next_open_at: string | null;
  message: string;
  message_en?: string;
}

export interface ProductOption {
  id: number;
  name: string;
  name_en?: string;
  price_delta: number | string;
  is_available: boolean;
}

export interface ProductOptionGroup {
  id: number;
  name: string;
  name_en?: string;
  min_select: number;
  max_select: number;
  options: ProductOption[];
}

/** An option the customer picked, copied into the cart line. */
export interface SelectedOption {
  id: number;
  group_id: number;
  group: string;
  group_en?: string;
  name: string;
  name_en?: string;
  price_delta: number | string;
}

export interface DeliveryZone {
  id: number;
  name: string;
  name_en?: string;
  fee: number | string;
  minimum_order: number | string | null;
  extra_minutes: number;
}

export interface Category {
  id: number;
  name: string;
  name_en?: string;
  slug: string;
  description: string;
  description_en?: string;
  image: string | null;
  icon: string | null;
  order: number;
  is_active?: boolean;
  product_count?: number;
}

export interface Product {
  id: number;
  category: number;
  category_name: string;
  category_name_en?: string;
  category_slug?: string;
  name: string;
  name_en?: string;
  slug: string;
  description: string;
  description_en?: string;
  long_description: string;
  long_description_en?: string;
  price: number | string;
  old_price: number | string | null;
  image: string | null;
  is_featured: boolean;
  is_popular: boolean;
  is_available: boolean;
  preparation_minutes: number;
  calories: number | null;
  tags: string[];
  tags_en?: string[];
  order: number;
  option_groups?: ProductOptionGroup[];
}

export interface Branch {
  id: number;
  name: string;
  name_en?: string;
  slug: string;
  address: string;
  address_en?: string;
  phone: string;
  map_url: string;
  latitude: number | string | null;
  longitude: number | string | null;
  opening_hours: OpeningHours;
  image: string | null;
  is_active?: boolean;
  order: number;
}

export interface CartItem {
  /** product id + chosen option ids: the same dish with different options is a separate line. */
  key: string;
  product: Product;
  quantity: number;
  note?: string;
  options: SelectedOption[];
}

export type FulfillmentType = 'delivery' | 'pickup' | 'dine_in';
export type PaymentMethod = 'cash' | 'card_on_delivery' | 'paymob';
export type PaymentStatus = 'not_required' | 'pending' | 'paid' | 'failed' | 'refunded';

export interface OrderPayload {
  customer_name: string;
  phone: string;
  email: string;
  address: string;
  area: string;
  notes: string;
  branch: number | null;
  delivery_zone?: number | null;
  fulfillment_type: FulfillmentType;
  payment_method: PaymentMethod;
  /** The scanned table's secret; makes this a dine-in order at that table. */
  table_token?: string;
  items: Array<{ product_id: number; quantity: number; option_ids: number[] }>;
  coupon_code?: string;
}

/** Rules of an applied promo code, as returned by POST /coupons/check/. */
export interface AppliedCoupon {
  code: string;
  description: string;
  description_en?: string;
  kind: 'percent' | 'fixed';
  value: string;
  max_discount: string | null;
  min_subtotal: string;
  discount: string;
}

export interface ManageCoupon {
  id: number;
  code: string;
  description: string;
  description_en?: string;
  kind: 'percent' | 'fixed';
  value: string;
  max_discount: string | null;
  min_subtotal: string;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  max_uses_per_phone: number | null;
  is_active: boolean;
  created_at: string;
  uses_count: number;
  discount_total: string;
}

export type ManageCouponInput = Partial<Omit<ManageCoupon, 'id' | 'created_at' | 'uses_count' | 'discount_total'>>;

export interface OrderItem {
  id: number;
  product: number | null;
  product_name: string;
  product_name_en?: string;
  options?: Array<{ id?: number; group: string; group_en?: string; name: string; name_en?: string; price_delta: number | string }>;
  unit_price: number | string;
  quantity: number;
  line_total: number | string;
}

export interface PaymentCheckoutResponse {
  order_number: string;
  payment_status: PaymentStatus;
  checkout_url: string;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  status_display: string;
  created_at: string;
}

export interface OrderResponse {
  order_number: string;
  code?: string;
  eta_minutes?: number;
  timeline?: OrderTimelineEvent[];
  status_display?: string;
  status: string;
  payment_method?: PaymentMethod;
  payment_status?: PaymentStatus;
  fulfillment_type?: FulfillmentType;
  total: number | string;
  subtotal?: number | string;
  delivery_fee?: number | string;
  discount?: number | string;
  coupon_code?: string;
  branch_name?: string | null;
  branch_name_en?: string | null;
  customer_name?: string;
  phone?: string;
  items: OrderItem[];
  created_at?: string;
  kitchen_ready_at?: string | null;
  table_label?: string;
}

export type Language = 'ar' | 'en';

export type StaffRole = 'manager' | 'cashier' | 'kitchen';

export interface AuthUser {
  username: string;
  name?: string;
  is_staff: boolean;
  is_superuser: boolean;
  /** manager: the whole dashboard. cashier: orders and sold-out switches only. kitchen: the kitchen screen only. */
  role?: StaffRole | null;
}

export interface StaffMember {
  id: number;
  username: string;
  name: string;
  role: StaffRole;
  is_active: boolean;
  is_superuser: boolean;
  last_login: string | null;
  date_joined: string;
  is_me: boolean;
}

export interface StaffInput {
  username?: string;
  name?: string;
  role?: StaffRole;
  password?: string;
  is_active?: boolean;
}

export interface ManageCategory extends Category {
  is_active: boolean;
  product_count: number;
}

export type ManageCategoryInput = Partial<Pick<ManageCategory, 'name' | 'name_en' | 'description' | 'description_en' | 'is_active' | 'order' | 'slug'>>;

export interface MenuOptionInput { id?: number; name: string; name_en?: string; price_delta: string | number; is_available: boolean }
export interface MenuOptionGroupInput { id?: number; name: string; name_en?: string; min_select: number; max_select: number; options: MenuOptionInput[] }

export interface ManageProductInput {
  category?: number;
  name?: string;
  name_en?: string;
  slug?: string;
  description?: string;
  description_en?: string;
  long_description?: string;
  long_description_en?: string;
  price?: string | number;
  old_price?: string | number | null;
  is_active?: boolean;
  is_available?: boolean;
  is_featured?: boolean;
  is_popular?: boolean;
  preparation_minutes?: number;
  calories?: number | null;
  tags?: string[];
  tags_en?: string[];
  option_groups?: MenuOptionGroupInput[];
}

export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'on_the_way' | 'completed' | 'cancelled';

export interface ManageOrder {
  order_number: string;
  code: string;
  eta_minutes: number;
  timeline: OrderTimelineEvent[];
  customer_name: string;
  phone: string;
  email: string;
  address: string;
  area: string;
  notes: string;
  branch: number | null;
  branch_name: string | null;
  delivery_zone?: number | null;
  delivery_zone_name?: string | null;
  fulfillment_type: FulfillmentType;
  fulfillment_display: string;
  payment_method: PaymentMethod;
  payment_display: string;
  payment_status: PaymentStatus;
  subtotal: number | string;
  delivery_fee: number | string;
  discount?: number | string;
  coupon_code?: string;
  total: number | string;
  currency: string;
  status: OrderStatus;
  status_display: string;
  created_at: string;
  /** Set when the kitchen screen marks the order as cooked. */
  kitchen_ready_at?: string | null;
  /** For dine-in orders: the table it goes to. */
  table_label?: string;
  items: OrderItem[];
}

export interface ManageProduct extends Product {
  is_active: boolean;
}

export interface ManageBranch extends Branch {
  is_active: boolean;
}

export interface ManageProductPatch {
  name?: string;
  price?: number | string;
  is_available?: boolean;
  is_active?: boolean;
  is_featured?: boolean;
  is_popular?: boolean;
  description?: string;
}

export interface ManageSettingsPatch {
  name?: string;
  name_en?: string;
  tagline?: string;
  tagline_en?: string;
  phone?: string;
  whatsapp?: string;
  address?: string;
  address_en?: string;
  delivery_fee?: number | string;
  minimum_order?: number | string;
  opening_hours?: OpeningHours;
  currency?: string;
  opens_at?: string;
  closes_at?: string;
  closed_days?: number[];
  is_accepting_orders?: boolean;
  pause_message?: string;
  pause_message_en?: string;
}

export interface ManageBranchPatch {
  name?: string;
  name_en?: string;
  address?: string;
  address_en?: string;
  phone?: string;
  is_active?: boolean;
  order?: number;
}

export interface ToastMessage {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export interface OwnerStats {
  currency: string;
  today: { orders: number; revenue: number | string; pending: number };
  totals: { orders: number; revenue: number | string; avg_order: number | string; completed: number };
  status_counts: Record<OrderStatus, number>;
  daily: Array<{ date: string; orders: number; revenue: number | string }>;
  top_products: Array<{ name: string; quantity: number; revenue: number | string }>;
}

export interface ManageDeliveryZone extends DeliveryZone {
  is_active: boolean;
  order: number;
  order_count: number;
}

export interface ManageDeliveryZoneInput {
  name: string;
  name_en?: string;
  fee: string;
  minimum_order: string | null;
  extra_minutes: number;
  is_active: boolean;
  order?: number;
}

export type ActivityTarget = 'order' | 'product' | 'category' | 'settings' | 'coupon' | 'zone' | 'branch' | 'staff' | 'auth' | 'report';

export interface ActivityEntry {
  id: number;
  created_at: string;
  actor: number | null;
  actor_name: string;
  action: string;
  target_type: ActivityTarget;
  target_type_label: string;
  target_id: string;
  target_label: string;
  summary: string;
  changes: Array<{ field: string; label: string; old: string; new: string }>;
}

export interface ActivityFilters {
  actor?: number | '';
  type?: string;
  date?: string;
  q?: string;
  page?: number;
}

export interface DailySummary {
  date: string;
  label: string;
  current_day: string;
  orders: number;
  cancelled: number;
  revenue: string;
  avg_order: string;
  delivery: number;
  pickup: number;
  dine_in?: number;
  discounts: string;
  top: Array<{ name: string; quantity: number; revenue: string }>;
  last_week_revenue: string;
  change_vs_last_week: number | null;
  busiest_hour: number | null;
  message: { title: string; body: string };
}

export interface KitchenTicket {
  order_number: string;
  code: string;
  status: OrderStatus;
  fulfillment_type: FulfillmentType;
  branch_name: string | null;
  /** For pickup and dine-in orders, so staff can call the customer by name. */
  customer_first_name: string;
  /** For dine-in orders. */
  table_label?: string;
  notes: string;
  created_at: string;
  confirmed_at: string | null;
  started_at: string | null;
  ready_at: string | null;
  cancelled_at: string | null;
  /** The slowest dish's prep time: the timer turns amber, then red, past it. */
  target_minutes: number;
  items: { id: number; name: string; quantity: number; options: string[] }[];
}

export interface KitchenBoard {
  server_time: string;
  pending_count: number;
  orders: KitchenTicket[];
  ready: KitchenTicket[];
  cancelled: KitchenTicket[];
}

export type KitchenAction = 'start' | 'ready' | 'undo-ready';

export interface TableInfo {
  token: string;
  label: string;
  branch: number;
  branch_name: string;
}

export interface ManageTable extends TableInfo {
  id: number;
  is_active: boolean;
  order_count: number;
  created_at: string;
}

export type TableCallKind = 'waiter' | 'bill';
export type TableCallPayment = '' | 'cash' | 'card';
export type TableCallStatus = 'open' | 'seen' | 'done' | 'cancelled';

export interface TableCall {
  id: number;
  kind: TableCallKind;
  payment: TableCallPayment;
  status: TableCallStatus;
  bill_total: string | number | null;
  bill_orders: number;
  created_at: string;
  seen_at: string | null;
  done_at: string | null;
}

export interface TableCallState {
  calls: TableCall[];
  bill: { total: string | number; orders: number };
}

export interface StaffTableCall extends TableCall {
  table_label: string;
  branch: number;
  branch_name: string;
  handled_by_name: string;
}
