import { changeCode, createCode, listCodes } from '@/lib/codes';
import { currentStaff, fail, readJson, sameOrigin } from '@/lib/http';

const whole = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const micros = (usd: unknown) => (typeof usd === 'number' && usd >= 0.01 && usd <= 1000 ? Math.round(usd * 1e6) : undefined);

export async function GET() {
  if (!(await currentStaff())) return fail(401, 'Sign in again');
  return Response.json({ codes: await listCodes() });
}

export async function POST(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'Blocked');
  const staff = await currentStaff();
  if (!staff) return fail(401, 'Sign in again');
  const b = await readJson(request, 5000);
  const minutes = whole(b?.minutes, 1, 527_040);
  const budgetMicros = micros(b?.budgetUsd);
  const maxDevices = whole(b?.maxDevices, 1, 100);
  const count = whole(b?.count ?? 1, 1, 50);
  if (!minutes || !budgetMicros || !maxDevices || !count) return fail(400, 'Check the time (up to 366 days), the budget ($0.01 to $1,000), the devices (1 to 100) and the number of codes (1 to 50).');
  const label = typeof b?.label === 'string' ? b.label.trim().slice(0, 80) : '';
  const made: string[] = [];
  for (let i = 0; i < count; i++) made.push((await createCode({ label, minutes, budgetMicros, maxDevices, staffId: staff.id })).code);
  return Response.json({ codes: made });
}

export async function PATCH(request: Request) {
  if (!(await sameOrigin())) return fail(403, 'Blocked');
  if (!(await currentStaff())) return fail(401, 'Sign in again');
  const b = await readJson(request, 2000);
  const id = whole(b?.id, 1, Number.MAX_SAFE_INTEGER);
  const addMinutes = b?.addMinutes === undefined ? 0 : whole(b.addMinutes, 1, 527_040);
  const addMicros = b?.addUsd === undefined ? 0 : micros(b.addUsd);
  if (!id || addMinutes === undefined || addMicros === undefined) return fail(400, 'Check the amount.');
  return (await changeCode(id, { revoke: b?.revoke === true, addMinutes, addMicros })) ? Response.json({ ok: true }) : fail(404, 'That code no longer exists.');
}
