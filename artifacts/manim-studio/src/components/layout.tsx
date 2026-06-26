import { Link, useLocation } from "wouter";
import { useHealthCheck } from "@workspace/api-client-react";
import { LayoutDashboard, History, Settings, PlaySquare, CheckCircle2, XCircle } from "lucide-react";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { data: health } = useHealthCheck();

  const isHealthy = health?.status === "ok";

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground dark">
      {/* Sidebar */}
      <aside className="w-16 md:w-64 border-r border-border bg-sidebar flex flex-col shrink-0 transition-all duration-300">
        <div className="h-16 flex items-center justify-center md:justify-start md:px-6 border-b border-sidebar-border shrink-0">
          <PlaySquare className="w-6 h-6 text-primary shrink-0" />
          <span className="ml-3 font-semibold text-lg tracking-tight hidden md:block">
            Manim Studio
          </span>
        </div>

        <nav className="flex-1 py-6 flex flex-col gap-2 px-2 md:px-4 overflow-y-auto">
          <Link href="/" className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${location === '/' ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground'}`}>
            <LayoutDashboard className="w-5 h-5 shrink-0" />
            <span className="hidden md:block font-medium">Studio</span>
          </Link>
          
          <Link href="/history" className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${location.startsWith('/history') ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground'}`}>
            <History className="w-5 h-5 shrink-0" />
            <span className="hidden md:block font-medium">History</span>
          </Link>
        </nav>

        <div className="p-4 border-t border-sidebar-border flex items-center justify-center md:justify-start gap-3 shrink-0">
          <div className="relative flex items-center justify-center">
            {isHealthy ? (
              <CheckCircle2 className="w-5 h-5 text-green-500" />
            ) : (
              <XCircle className="w-5 h-5 text-red-500" />
            )}
            {isHealthy && (
              <span className="absolute w-2 h-2 bg-green-500 rounded-full animate-ping opacity-75"></span>
            )}
          </div>
          <div className="hidden md:flex flex-col">
            <span className="text-xs font-medium text-sidebar-foreground">API Status</span>
            <span className="text-[10px] text-muted-foreground">{isHealthy ? 'Connected' : 'Disconnected'}</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden relative">
        {children}
      </main>
    </div>
  );
}
