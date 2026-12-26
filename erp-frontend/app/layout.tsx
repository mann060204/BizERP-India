import type { Metadata } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import Providers from './providers';
import ThemeProvider from '../components/ThemeProvider';
import GlobalCalculator from '@/components/shared/GlobalCalculator';
import GlobalKeyboardManager from '@/components/shared/GlobalKeyboardManager';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Indian Business ERP | Manage GST, Sales & Inventory',
  description:
    'A complete cloud-based ERP for Indian businesses. Manage GST billing, inventory, sales, purchases, and financial reports in one place.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${plusJakarta.variable}`}>
      <body className="font-sans antialiased overflow-x-clip">
        <ThemeProvider>
          <Providers>{children}</Providers>
          <GlobalKeyboardManager />
          <GlobalCalculator />
        </ThemeProvider>
      </body>
    </html>
  );
}

