import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { financeChecks, type FinanceCheck } from "@/modules/loja/queries";
import { PageHeader } from "@/modules/loja/ui/bits";
import { CancelCheckButton } from "@/modules/loja/ui/controls";

export const metadata: Metadata = { title: "Conferência" };
const KINDS: { kind: FinanceCheck["kind"]; title: string; why: string; reason?: string }[] = [
  { kind: "total", title: "Parece o total da planilha", why: "O valor é a soma exata de todas as outras parcelas da mesma conta, então deve ser a coluna TOTAL lançada como se fosse uma conta a pagar.", reason: "Era o total da planilha, não uma conta a pagar" },
  { kind: "duplicado", title: "Pode estar repetido", why: "Existe outro lançamento com a mesma descrição, valor, vencimento, conta e fornecedor.", reason: "Lançamento repetido" },
  { kind: "sem_conta", title: "Sem conta escolhida", why: "Estes valores não aparecem em nenhum grupo das contas da loja. Edite o lançamento e escolha a conta." },
];

export default async function ChecksPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const checks = await financeChecks(s.org.id), edit = can(s.permissions, "financeiro", "edit");
  return (
    <div>
      <PageHeader title="Conferência" description="Lançamentos que podem ter entrado errado. Nada é alterado sem você confirmar." />
      {!checks.length ? <EmptyState title="Tudo certo" description="Nenhum lançamento repetido, sem conta ou com cara de total." /> : KINDS.map((k) => {
        const rows = checks.filter((c) => c.kind === k.kind);
        if (!rows.length) return null;
        return (
          <section key={k.kind} className="mb-4 overflow-hidden rounded-lg border border-border bg-surface">
            <div className="border-b border-border bg-surface-2/60 px-4 py-3"><h2 className="flex flex-wrap justify-between gap-2 text-sm font-semibold"><span>{k.title}</span><span className="tabular">{formatBRL(rows.reduce((a, r) => a + r.amount, 0))}</span></h2>
              <p className="mt-0.5 text-[13px] text-muted">{k.why}</p></div>
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56"><p className="text-sm font-medium">{r.category_name ?? r.description}{r.supplier_name && ` · ${r.supplier_name}`}</p>
                    <p className="text-[12px] text-muted">{r.description}. Vence em {formatDate(r.due_date)}{r.kind === "total" && `, igual à soma dos outros ${r.others} lançamentos`}.</p></div>
                  <span className="text-sm font-semibold tabular">{formatBRL(r.amount)}</span>
                  <div className="flex gap-1.5"><Link href={`/contas/lancamentos?status=todos&q=${encodeURIComponent(r.description)}`} className="inline-flex h-8 items-center rounded-md border border-border-strong px-3 text-[13px] hover:bg-surface-2">Ver</Link>
                    {edit && k.reason && r.status === "pendente" && <CancelCheckButton id={r.id} name={r.category_name ?? r.description} amount={r.amount} reason={k.reason} />}</div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
