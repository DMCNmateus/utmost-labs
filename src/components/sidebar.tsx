"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import {
  BarChart3, Boxes, Crown, LayoutDashboard, ListChecks, LogOut, Megaphone, Menu, Moon, Plug, Ruler, ShoppingCart, Sun, Target, X,
} from "lucide-react";
import { useAppState } from "./app-state";
import { cx } from "./ui";

const MAIN = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/campanhas", label: "Campanhas", icon: Megaphone },
  { href: "/vendas", label: "Vendas", icon: ShoppingCart },
  { href: "/quizzes", label: "Quizzes", icon: ListChecks },
  { href: "/conectar", label: "Conectar", icon: Plug },
];
const HUB = [
  { href: "/criativos/levas", label: "Levas de criativos", icon: Boxes },
  { href: "/criativos/assertividade", label: "Assertividade das levas", icon: Target },
  { href: "/criativos/campeoes", label: "Criativos campeões", icon: Crown },
  { href: "/criativos/regras", label: "Regras", icon: Ruler },
];

function ThemeToggle() {
  const dark = useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      return () => mo.disconnect();
    },
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  return (
    <button
      type="button"
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle("dark", next);
        try {
          localStorage.setItem("theme", next ? "dark" : "light");
        } catch {}
      }}
      className="flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-sm text-white/60 transition hover:bg-white/5 hover:text-white"
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
      {dark ? "Tema claro" : "Tema escuro"}
    </button>
  );
}

function NavLink({ href, label, icon: Icon, onClick }: { href: string; label: string; icon: typeof BarChart3; onClick?: () => void }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path.startsWith(href);
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cx(
        "flex items-center gap-3 rounded-full px-1.5 py-1.5 text-sm transition",
        active ? "glass-pill font-medium text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white",
      )}
    >
      <span
        className={cx(
          "grid h-8 w-8 shrink-0 place-items-center rounded-full",
          active ? "bg-gradient-to-b from-[#3a7bff] to-[#0b3bd6] text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.55),0_4px_14px_-4px_rgba(31,94,255,.9)]" : "",
        )}
      >
        <Icon size={16} />
      </span>
      {label}
    </Link>
  );
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const { platform, setPlatform, ds } = useAppState();
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-2 pb-6 pt-2">
        <div className="glass-orb grid h-10 w-10 place-items-center rounded-full text-sm font-bold text-white">U</div>
        <div>
          <p className="text-[15px] font-semibold text-white">UTMs Labs</p>
          <p className="text-[11px] text-white/50">Tracker de vendas</p>
        </div>
      </div>

      <div className="mb-5 px-1">
        <div className="grid grid-cols-2 rounded-full border border-white/10 bg-white/[0.04] p-1">
          {(["meta", "tiktok"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatform(p)}
              className={cx(
                "rounded-full px-2 py-1.5 text-xs font-semibold transition",
                platform === p ? "glass-pill text-white" : "text-white/55 hover:text-white",
              )}
            >
              {p === "meta" ? "Meta" : "TikTok"}
            </button>
          ))}
        </div>
        {platform === "tiktok" && ds && !ds.sources.tiktok && (
          <p className="mt-1.5 px-1 text-[11px] text-white/50">TikTok não conectado: o gasto aparece como sem dados.</p>
        )}
      </div>

      <nav className="space-y-1">
        {MAIN.map((i) => (
          <NavLink key={i.href} {...i} onClick={onNavigate} />
        ))}
      </nav>
      <div className="mx-2 my-4 h-px bg-white/10" />
      <p className="mb-2 px-3 text-[11px] font-medium text-white/45">Creative Hub</p>
      <nav className="space-y-1">
        {HUB.map((i) => (
          <NavLink key={i.href} {...i} onClick={onNavigate} />
        ))}
      </nav>

      <div className="mt-auto space-y-0.5 border-t border-white/10 pt-3">
        <ThemeToggle />
        <form action="/auth/signout" method="post">
          <button type="submit" className="flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-sm text-white/60 transition hover:bg-white/5 hover:text-white">
            <LogOut size={16} />
            Sair
          </button>
        </form>
      </div>
    </div>
  );
}

export function Sidebar() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 p-4 lg:block">
        <SidebarBody />
      </aside>
      <div className="shell sticky top-0 z-30 flex items-center justify-between px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="glass-orb grid h-8 w-8 place-items-center rounded-full text-xs font-bold text-white">U</div>
          <span className="text-sm font-semibold text-white">UTMs Labs</span>
        </div>
        <button type="button" aria-label="Abrir menu" onClick={() => setOpen(true)} className="glass-pill rounded-full p-2 text-white">
          <Menu size={18} />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="shell absolute inset-y-0 left-0 w-72 p-4 shadow-2xl">
            <button type="button" aria-label="Fechar menu" onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded-full p-1.5 text-white/70 hover:bg-white/10">
              <X size={18} />
            </button>
            <SidebarBody onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
