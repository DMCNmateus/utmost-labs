import { AppStateProvider } from "@/components/app-state";
import { Sidebar } from "@/components/sidebar";
import { LoadErrorBanner } from "@/components/load-error";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppStateProvider>
      <div className="shell flex min-h-screen flex-col lg:flex-row">
        <Sidebar />
        <main className="min-w-0 flex-1 bg-bg px-4 py-5 lg:my-2 lg:mr-2 lg:rounded-[28px] lg:px-8 lg:py-7 lg:shadow-[0_0_0_1px_rgba(255,255,255,.06),0_30px_80px_-30px_rgba(31,94,255,.35)]">
          <div className="mx-auto max-w-[1400px]">
            <LoadErrorBanner />
            {children}
          </div>
        </main>
      </div>
    </AppStateProvider>
  );
}
