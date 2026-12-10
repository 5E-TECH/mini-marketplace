import type { RouteObject } from 'react-router';

/**
 * `/orders` — ro'yxat, `/orders/:id` — tafsilot. Ikkalasi bitta sahifa (yo'lsiz ota marshrut): buyurtma ochilib-yopilganda
 * ro'yxat qayta chizilmaydi — telefonda orqaga qaytganda o'sha joyda, kompyuterda panel jadval yonida almashadi.
 */
export const routes: RouteObject[] = [
  {
    lazy: async () => ({ Component: (await import('./OrdersPage')).default }),
    children: [{ index: true }, { path: ':id' }],
  },
];
