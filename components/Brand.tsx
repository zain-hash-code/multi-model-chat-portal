import type { Branding } from '@/lib/branding';

export function Brand({ branding }: { branding: Pick<Branding, 'name' | 'logo'> }) {
  return (
    <div className="brandmark">
      {branding.logo ? <img src={`/files/${branding.logo}`} alt="" /> : <i aria-hidden="true">{[...branding.name][0]?.toUpperCase()}</i>}
      <span>{branding.name}</span>
    </div>
  );
}
