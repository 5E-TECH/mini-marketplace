/** Docker/Uptime Kuma uchun: sayt serveri tirikmi (API ga bog'liq emas). */
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
