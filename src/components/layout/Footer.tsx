import { BRAND } from '../../config/brand';

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-neutral-200 bg-white px-4 py-4 text-center text-xs text-neutral-400">
      © {year} {BRAND.name} · {BRAND.tagline}
    </footer>
  );
}
