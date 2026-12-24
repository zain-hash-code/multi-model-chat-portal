import { redirect } from 'next/navigation';
import { Admin } from '@/components/Admin';
import { listCodes } from '@/lib/codes';
import { currentStaff } from '@/lib/http';
import { view } from '@/lib/view';

export default async function AdminPage() {
  const me = await currentStaff();
  if (!me) redirect('/admin/login');
  const { branding, theme } = await view();
  return <Admin me={me} branding={branding} theme={theme} codes={JSON.parse(JSON.stringify(await listCodes()))} />;
}
