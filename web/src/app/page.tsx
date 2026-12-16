"use client";

import MarketingHome from "@/components/home/marketing/MarketingHome";
import TenantLauncher from "@/components/home/TenantLauncher";
import { useSession } from "@/lib/useSession";

export default function HomePage() {
  const { tenant, loading } = useSession({ required: false });
  if (!loading && tenant) return <TenantLauncher />;
  return <MarketingHome />;
}
