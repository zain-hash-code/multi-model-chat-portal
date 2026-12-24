import { redirect } from 'next/navigation';
import { Chat } from '@/components/Chat';
import { percent } from '@/lib/budget';
import { rows } from '@/lib/db';
import { currentAccess } from '@/lib/http';
import { demoMode, models } from '@/lib/models';
import { view } from '@/lib/view';

export default async function Home() {
  const access = await currentAccess();
  if (!access) redirect('/enter');
  const v = await view();
  return (
    <Chat
      {...v}
      demo={demoMode()}
      models={models().map(({ id, label }) => ({ id, label }))}
      usage={percent(access.used_micros, access.budget_micros)}
      expiresAt={access.expires_at.toISOString()}
      chats={await rows('SELECT id, title FROM conversations WHERE code_id = $1 ORDER BY updated_at DESC LIMIT 200', access.id)}
    />
  );
}
