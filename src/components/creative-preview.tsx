"use client";

import { useEffect, useState } from "react";
import { ExternalLink, ImageOff, Play, X } from "lucide-react";
import { cx } from "./ui";
import type { Ad } from "@/lib/types";

const FORMATS = [
  { value: "MOBILE_FEED_STANDARD", label: "Feed" },
  { value: "INSTAGRAM_STANDARD", label: "Instagram" },
  { value: "INSTAGRAM_STORY", label: "Stories" },
  { value: "INSTAGRAM_REELS", label: "Reels" },
];

/** Miniatura do criativo; clicando, abre a pré-visualização do Meta. */
export function CreativeThumb({ ad, size = 36, onOpen }: { ad: Ad; size?: number; onOpen: (ad: Ad) => void }) {
  const [broken, setBroken] = useState(false);
  const src = ad.thumbnailUrl ?? ad.imageUrl ?? null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(ad);
      }}
      title="Ver o criativo"
      className="relative shrink-0 overflow-hidden rounded-lg border border-line bg-subtle transition hover:ring-2 hover:ring-accent"
      style={{ width: size, height: size }}
    >
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <ImageOff size={size * 0.4} className="m-auto text-muted" />
      )}
      {ad.videoId && (
        <span className="absolute bottom-0.5 right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-black/60 text-white">
          <Play size={8} fill="currentColor" />
        </span>
      )}
    </button>
  );
}

export function CreativeModal({ ad, onClose, sample }: { ad: Ad; onClose: () => void; sample?: boolean }) {
  const [format, setFormat] = useState("MOBILE_FEED_STANDARD");
  const [state, setState] = useState<{ src: string | null; permalink: string | null; error?: string } | null>(null);

  useEffect(() => {
    if (sample) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(null);
    fetch(`/api/meta/preview?ad=${encodeURIComponent(ad.id)}&format=${format}`)
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
      .then(({ ok, j }) => alive && setState(ok ? { src: j.src ?? null, permalink: j.permalink ?? null } : { src: null, permalink: null, error: j.error ?? "erro" }))
      .catch(() => alive && setState({ src: null, permalink: null, error: "sem conexão" }));
    return () => {
      alive = false;
    };
  }, [ad.id, format, sample]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-4 backdrop-blur-sm" onClick={onClose}>
      <div className="glass flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-card" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-fg" title={ad.name}>
              {ad.name}
            </p>
            <p className="font-mono text-[11px] text-muted">anúncio {ad.id}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full p-1.5 hover:bg-subtle">
            <X size={16} />
          </button>
        </div>

        <div className="flex gap-1 px-5 pt-3">
          {FORMATS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFormat(f.value)}
              className={cx("rounded-full px-3 py-1 text-xs font-medium transition", format === f.value ? "bg-accent text-white" : "text-muted hover:bg-subtle")}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {sample ? (
            <p className="rounded-xl bg-subtle px-4 py-10 text-center text-sm text-muted">Nos dados de exemplo não há criativo pra mostrar.</p>
          ) : !state ? (
            <div className="h-[520px] animate-pulse rounded-xl bg-subtle" />
          ) : state.src ? (
            <iframe
              key={state.src}
              src={state.src}
              title={`Pré-visualização de ${ad.name}`}
              className="mx-auto h-[560px] w-full max-w-[340px] rounded-xl border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-popups"
              loading="lazy"
            />
          ) : (
            <div className="space-y-3">
              {(ad.imageUrl || ad.thumbnailUrl) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ad.imageUrl ?? ad.thumbnailUrl ?? ""} alt="" referrerPolicy="no-referrer" className="w-full rounded-xl" />
              )}
              <p className="text-xs text-muted">
                O Meta não devolveu a pré-visualização nesse formato{state.error ? ` (${state.error})` : ""}. Tente outro formato.
              </p>
            </div>
          )}

          {(ad.creativeTitle || ad.creativeBody) && (
            <div className="mt-4 space-y-1 rounded-xl bg-subtle px-4 py-3">
              {ad.creativeTitle && <p className="text-sm font-semibold text-fg">{ad.creativeTitle}</p>}
              {ad.creativeBody && <p className="whitespace-pre-line text-sm text-muted">{ad.creativeBody}</p>}
            </div>
          )}
        </div>

        {state?.permalink && (
          <div className="border-t border-line px-5 py-3">
            <a href={state.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">
              Abrir a publicação no Facebook <ExternalLink size={13} />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
