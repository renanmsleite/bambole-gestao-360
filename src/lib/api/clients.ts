// Catálogo de clientes das chaves de API (seguro para o navegador).
export const API_CLIENTS = ["claude", "chatgpt", "muse", "n8n", "outra"] as const;
export type ApiClient = (typeof API_CLIENTS)[number];
export const API_CLIENT_LABELS: Record<ApiClient, string> = {
  claude: "Claude", chatgpt: "ChatGPT", muse: "Muse", n8n: "n8n", outra: "Outra IA ou automação",
};
