import type { MetadataRoute } from "next";

// App instalável (PWA): ícone na tela inicial, abre em tela cheia direto no painel.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bambolê - Gestão 360°",
    short_name: "Bambolê 360",
    description: "Toda a Bambolê. Em um só lugar.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    lang: "pt-BR",
    dir: "ltr",
    background_color: "#F8F5EF",
    theme_color: "#695044",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Vendas do dia", url: "/vendas", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Contas da loja", url: "/contas", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Fornecedores", url: "/fornecedores", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
