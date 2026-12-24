import '@mileway/ui/styles.css';
import type { ReactNode } from 'react';
export const metadata = {
  title: 'Mileway | Admin',
  description: 'Mileway Delhi NCR browser-based rides',
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
