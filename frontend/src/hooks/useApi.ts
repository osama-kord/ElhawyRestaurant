import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, currentLanguage } from '../lib/api';
import { translate } from '../i18n/translations';
import { demoBranches, demoCategories, demoProducts, demoSettings } from '../lib/demo';
import type { Branch, Category, DeliveryZone, OrderPayload, OrderResponse, Product, Settings } from '../types';

export const queryKeys = {
  settings: ['settings'] as const,
  categories: ['categories'] as const,
  products: (filters?: object) => ['products', filters || {}] as const,
  product: (slug: string) => ['product', slug] as const,
  branches: ['branches'] as const,
  deliveryZones: ['delivery-zones'] as const,
  order: (number: string) => ['order', number] as const,
};

const queryOptions = { retry: 1, staleTime: 60_000, refetchOnWindowFocus: false };

export const useSettings = () => {
  const query = useQuery({
    ...queryOptions,
    queryKey: queryKeys.settings,
    // Re-check every minute so the open/closed badge stays truthful on a long visit.
    refetchInterval: 60_000,
    queryFn: async () => {
      try {
        return { data: await api.settings(), fallback: false };
      } catch {
        return { data: demoSettings, fallback: true };
      }
    },
  });
  return { ...query, data: query.data?.data ?? demoSettings, isFallback: query.data?.fallback ?? false };
};

export const useCategories = () => {
  const query = useQuery({
    ...queryOptions,
    queryKey: queryKeys.categories,
    queryFn: async () => {
      try {
        return { data: await api.categories(), fallback: false };
      } catch {
        return { data: demoCategories, fallback: true };
      }
    },
  });
  return { ...query, data: query.data?.data ?? [], isFallback: query.data?.fallback ?? false };
};

interface ProductFilters {
  category?: string;
  search?: string;
  featured?: boolean;
  popular?: boolean;
}

const fallbackProducts = (filters?: ProductFilters) => {
  let products = [...demoProducts];
  if (filters?.category) {
    const category = demoCategories.find((item) => item.slug === filters.category);
    products = products.filter((item) => item.category === category?.id || item.slug === filters.category);
  }
  if (filters?.search?.trim()) {
    const term = filters.search.trim().toLocaleLowerCase('ar');
    products = products.filter((item) =>
      [item.name, item.name_en, item.description, item.description_en, item.category_name, item.category_name_en, ...item.tags, ...(item.tags_en || [])]
        .join(' ').toLocaleLowerCase('ar').includes(term),
    );
  }
  if (filters?.featured) products = products.filter((item) => item.is_featured);
  if (filters?.popular) products = products.filter((item) => item.is_popular);
  return products;
};

export const useProducts = (filters?: ProductFilters, enabled = true) => {
  const query = useQuery({
    ...queryOptions,
    queryKey: queryKeys.products(filters),
    queryFn: async () => {
      try {
        return { data: await api.products(filters), fallback: false };
      } catch {
        return { data: fallbackProducts(filters), fallback: true };
      }
    },
    enabled,
    placeholderData: keepPreviousData,
  });
  return { ...query, data: query.data?.data ?? [], isFallback: query.data?.fallback ?? false };
};

export const useProduct = (slug: string) => {
  const query = useQuery({
    ...queryOptions,
    queryKey: queryKeys.product(slug),
    queryFn: async () => {
      try {
        return { data: await api.product(slug), fallback: false };
      } catch {
        const product = demoProducts.find((item) => item.slug === slug);
        if (!product) throw new Error(translate(currentLanguage(), 'productNotFound'));
        return { data: product, fallback: true };
      }
    },
    enabled: Boolean(slug),
  });
  return { ...query, data: query.data?.data, isFallback: query.data?.fallback ?? false };
};

export const useBranches = () => {
  const query = useQuery({
    ...queryOptions,
    queryKey: queryKeys.branches,
    queryFn: async () => {
      try {
        return { data: await api.branches(), fallback: false };
      } catch {
        return { data: demoBranches, fallback: true };
      }
    },
  });
  return { ...query, data: query.data?.data ?? [], isFallback: query.data?.fallback ?? false };
};

export const useDeliveryZones = () => {
  const query = useQuery({
    ...queryOptions,
    queryKey: queryKeys.deliveryZones,
    queryFn: () => api.deliveryZones().catch(() => [] as DeliveryZone[]),
  });
  return { ...query, data: query.data ?? [] };
};

export const useCreateOrder = () => {
  const queryClient = useQueryClient();
  return useMutation<OrderResponse, Error, { payload: OrderPayload; idempotencyKey: string }>({
    mutationFn: ({ payload, idempotencyKey }) => api.createOrder(payload, idempotencyKey),
    onSuccess: (order) => queryClient.setQueryData(queryKeys.order(order.order_number), order),
  });
};

export const useCreatePaymobCheckout = () =>
  useMutation({
    mutationFn: (orderNumber: string) => api.createPaymobCheckout(orderNumber),
  });

export const useTrackOrder = (orderNumber: string) =>
  useQuery({
    ...queryOptions,
    queryKey: queryKeys.order(orderNumber),
    queryFn: () => api.trackOrder(orderNumber),
    enabled: Boolean(orderNumber),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

export const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : translate(currentLanguage(), 'unexpectedError');
