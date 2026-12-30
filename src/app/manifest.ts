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
    background_color: "#FBF6EE",
    theme_color: "#FFFDF9",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/bambole-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/bambole-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/bambole-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Vendas", url: "/vendas", icons: [{ src: "/icons/bambole-192.png", sizes: "192x192" }] },
      { name: "Contas da loja", url: "/contas", icons: [{ src: "/icons/bambole-192.png", sizes: "192x192" }] },
      { name: "Fornecedores", url: "/fornecedores", icons: [{ src: "/icons/bambole-192.png", sizes: "192x192" }] },
    ],
  };
}
