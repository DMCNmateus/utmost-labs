import { TRACKER_JS } from "@/lib/tracker-script";

// Script de rastreio público: qualquer página do funil carrega daqui.
export function GET() {
  return new Response(TRACKER_JS, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
