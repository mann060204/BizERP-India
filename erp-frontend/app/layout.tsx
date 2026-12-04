import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import Providers from './providers';
import ThemeProvider from '../components/ThemeProvider';
import GlobalCalculator from '@/components/shared/GlobalCalculator';
import GlobalKeyboardManager from '@/components/shared/GlobalKeyboardManager';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'Indian Business ERP | Manage GST, Sales & Inventory',
  description:
    'A complete cloud-based ERP for Indian businesses. Manage GST billing, inventory, sales, purchases, and financial reports in one place.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased`}>
        <ThemeProvider>
          <Providers>{children}</Providers>
          <GlobalKeyboardManager />
          <GlobalCalculator />
        </ThemeProvider>
      </body>
    </html>
  );
}

