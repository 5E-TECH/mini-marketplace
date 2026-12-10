// toBeInTheDocument, toHaveAttribute va boshqa DOM matcherlari (vitest globals bilan)
import '@testing-library/jest-dom/vitest';

// Testlar production sahifasini tekshiradi: Pixel yoqilgan (`MetaPixel` yuklovchisi shu belgini qo'yadi). Meta o'chiq
// holat (Pixel ID yo'q, staging) — `delete window.nafisMeta`
window.nafisMeta = { pixelId: '1234567890123' };
