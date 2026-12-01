import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Projektledaren · ASSA', description: 'Tid, estimat och projektuppföljning för ASSA.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="sv"><body>{children}</body></html>;
}
