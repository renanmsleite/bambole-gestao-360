import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";

vi.mock("server-only", () => ({}));
import { formatPhone, renderTemplate, serviceWindow, templateVars, toWaId } from "@/lib/whatsapp";
import { mapTemplateStatus, sendMessage, templatePayload, textPayload, verifySignature, waConfig } from "@/lib/whatsapp/cloud";

describe("regras puras", () => {
  it("janela de 24h conta da última mensagem do cliente", () => {
    const now = Date.parse("2026-11-30T12:00:00Z");
    expect(serviceWindow("2026-11-30T10:00:00Z", now)).toMatchObject({ open: true, minutesLeft: 22 * 60 });
    expect(serviceWindow("2026-11-29T11:59:00Z", now).open).toBe(false);
    expect(serviceWindow(null, now).open).toBe(false);
  });
  it("variáveis de template e renderização", () => {
    expect(templateVars("Oi {{1}}, chegou {{2}} no tamanho {{3}}")).toBe(3);
    expect(renderTemplate("Oi {{1}}, chegou {{2}}", ["Maria"])).toBe("Oi Maria, chegou {{2}}");
  });
  it("telefone no formato da API e para exibição", () => {
    expect(toWaId("(16) 99999-0001")).toBe("5516999990001");
    expect(toWaId("123")).toBeNull();
    expect(formatPhone("5516999990001")).toBe("(16) 99999-0001");
  });
});

describe("Cloud API (oficial)", () => {
  const env = { ...process.env };
  beforeEach(() => { for (const k of Object.keys(process.env)) if (k.startsWith("WHATSAPP_")) delete process.env[k]; });
  afterEach(() => { process.env = { ...env }; vi.restoreAllMocks(); });

  it("assinatura do webhook: aceita só HMAC-SHA256 correto com o App Secret", () => {
    const body = '{"object":"whatsapp_business_account"}';
    const sig = "sha256=" + createHmac("sha256", "segredo").update(body).digest("hex");
    expect(verifySignature(body, sig, "segredo")).toBe(true);
    expect(verifySignature(body + " ", sig, "segredo")).toBe(false);
    expect(verifySignature(body, sig, "outro")).toBe(false);
    expect(verifySignature(body, null, "segredo")).toBe(false);
  });

  it("sem variáveis de ambiente, nada é chamado e o motivo é informado", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    expect(waConfig().ready).toBe(false);
    const r = await sendMessage(textPayload("5516999990001", "oi"));
    expect(r).toMatchObject({ ok: false, status: 503 });
    expect(f).not.toHaveBeenCalled();
  });

  it("monta payloads oficiais de texto e template e mapeia status da Meta", () => {
    expect(textPayload("551699", "oi")).toMatchObject({ messaging_product: "whatsapp", type: "text", text: { body: "oi", preview_url: false } });
    expect(templatePayload("551699", "novidades", "pt_BR", ["Maria"])).toMatchObject({ type: "template", template: { name: "novidades", language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: "Maria" }] }] } });
    expect(templatePayload("551699", "pedido_pronto", "pt_BR", []).template).not.toHaveProperty("components");
    expect([mapTemplateStatus("APPROVED"), mapTemplateStatus("PENDING"), mapTemplateStatus("REJECTED"), mapTemplateStatus("x")]).toEqual(["aprovado", "em_analise", "rejeitado", null]);
  });

  it("com credenciais, envia para o endpoint oficial com o token no cabeçalho", async () => {
    Object.assign(process.env, { WHATSAPP_ACCESS_TOKEN: "tok", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_WABA_ID: "w", WHATSAPP_APP_SECRET: "s", WHATSAPP_VERIFY_TOKEN: "v", WHATSAPP_ORG_ID: "o" });
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));
    const r = await sendMessage(textPayload("5516999990001", "oi"));
    expect(r).toEqual({ ok: true, wamid: "wamid.1" });
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toBe("https://graph.facebook.com/v21.0/123/messages");
    expect((init as RequestInit).headers).toMatchObject({ authorization: "Bearer tok" });
  });
});
