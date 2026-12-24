import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/LoginForm';
import { currentStaff } from '@/lib/http';
import { view } from '@/lib/view';

export default async function Login() {
  if (await currentStaff()) redirect('/admin');
  const { branding } = await view();
  return <main className="gate"><div className="left"><h2>{branding.name}</h2></div><div className="right"><LoginForm /></div></main>;
}
