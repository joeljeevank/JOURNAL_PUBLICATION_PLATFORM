import type { Metadata } from 'next';
import { AdminLoginClient } from '@/components/AdminLoginClient';

export const metadata: Metadata = {
  title: 'Admin Login — The Campus Scholar Console',
  description: 'Administrator login for The Campus Scholar Content Management System.',
};

export default function AdminLoginPage() {
  return <AdminLoginClient />;
}
