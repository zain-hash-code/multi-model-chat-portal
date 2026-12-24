import { redirect } from 'next/navigation';
import { Brand } from '@/components/Brand';
import { EnterForm } from '@/components/EnterForm';
import { Prefs } from '@/components/Prefs';
import { currentAccess } from '@/lib/http';
import { view } from '@/lib/view';

export default async function Enter() {
  if (await currentAccess()) redirect('/');
  const v = await view();
  return (
    <main className="gate">
      <div className="left">{v.branding.logo ? <Brand branding={v.branding} /> : <h2>{v.branding.name}</h2>}</div>
      <div className="right"><Prefs lang={v.lang} theme={v.theme} words={v.words} /><EnterForm words={v.words} /></div>
    </main>
  );
}
