"use client";
import * as React from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { ACTIONS, ACTION_LABELS, ROLES, ROLE_LABELS, type AppRole, type PermAction } from "@/lib/permissions";
import { setRolePermission } from "@/modules/configuracoes/actions";
import { cn } from "@/lib/utils";

type Row = { role: string; permission_key: string } & Record<`can_${PermAction}`, boolean>;
const EDITABLE_ROLES = ROLES.filter((r) => r !== "proprietario");

export function PermissionMatrix({ catalog, rows, editable }: {
  catalog: { key: string; label: string; description: string | null; module: string }[]; rows: Row[]; editable: boolean;
}) {
  const [role, setRole] = React.useState<AppRole>("administrador");
  const [state, setState] = React.useState(rows);
  const [pending, setPending] = React.useState<string | null>(null);
  const get = (key: string) => state.find((r) => r.role === role && r.permission_key === key);

  async function toggle(key: string, action: PermAction, value: boolean) {
    const cur = get(key);
    const flags = Object.fromEntries(ACTIONS.map((a) => [a, cur ? cur[`can_${a}`] : false])) as Record<PermAction, boolean>;
    flags[action] = value;
    if (action === "view" && !value) ACTIONS.forEach((a) => (flags[a] = false)); // sem ver, nada mais
    if (action !== "view" && value) flags.view = true;                           // qualquer ação exige ver
    setPending(key + action);
    const r = await setRolePermission(role, key, flags);
    setPending(null);
    if (!r.ok) { toast.error(r.error); return; }
    setState((s) => [...s.filter((x) => !(x.role === role && x.permission_key === key)),
      { role, permission_key: key, ...Object.fromEntries(ACTIONS.map((a) => [`can_${a}`, flags[a]])) } as Row]);
  }

  return (
    <div>
      <p className="mb-4 max-w-3xl text-sm text-muted">Permissões padrão de cada perfil. O Proprietário tem acesso total e não é editável. Exceções individuais ficam em Usuários. A regra é aplicada no banco de dados (Row Level Security), não só na tela.</p>
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Perfil">
        {EDITABLE_ROLES.map((r) => (
          <button key={r} role="tab" aria-selected={role === r} onClick={() => setRole(r)}
            className={cn("rounded-md border px-3 py-1.5 text-[13px]", role === r ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:bg-surface-2")}>
            {ROLE_LABELS[r]}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-surface-2/60 text-left text-[12px] text-muted">
            <tr><th className="px-4 py-2.5 font-medium">Módulo / funcionalidade</th>{ACTIONS.map((a) => <th key={a} className="px-3 py-2.5 text-center font-medium">{ACTION_LABELS[a]}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-border">
            {catalog.map((c) => {
              const cur = get(c.key);
              return (
                <tr key={c.key} className={c.key.includes(".") ? "bg-surface-2/20" : undefined}>
                  <td className="px-4 py-2.5">
                    <p className={c.key.includes(".") ? "pl-4 text-[13px]" : "font-medium"}>{c.label}</p>
                    {c.description && <p className={cn("text-[12px] text-subtle", c.key.includes(".") && "pl-4")}>{c.description}</p>}
                  </td>
                  {ACTIONS.map((a) => (
                    <td key={a} className="px-3 py-2.5 text-center">
                      <Switch checked={cur ? cur[`can_${a}`] : false} disabled={!editable || pending === c.key + a}
                        onCheckedChange={(v) => toggle(c.key, a, v)} aria-label={`${ROLE_LABELS[role]} · ${c.label} · ${ACTION_LABELS[a]}`} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
