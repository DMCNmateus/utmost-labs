import type { NextConfig } from "next";

// Painel privado: tudo é dinâmico e depende da sessão, então não usamos Cache Components.
const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
