import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RentFlow - Rental & Rent Collection SaaS for India',
  description: 'Automated rent dues, UPI links, WhatsApp reminders, and real-time reconciliation.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
