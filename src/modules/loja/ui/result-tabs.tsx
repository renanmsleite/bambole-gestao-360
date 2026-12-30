import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";

/** As três visões do resultado da loja ficam em um só item do menu. */
export function ResultTabs() {
  return <div className="mb-5"><SettingsNav tabs={[{ href: "/resultado", label: "Para onde vai o dinheiro" }, { href: "/balanco", label: "Balanço mês a mês" }, { href: "/fluxo", label: "Próximos meses" }]} root="/resultado" /></div>;
}
