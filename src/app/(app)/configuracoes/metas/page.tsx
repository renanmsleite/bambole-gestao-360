import { redirect } from "next/navigation";

/** As metas passaram para Comercial › Metas (diárias, semanais, mensais, anuais e por vendedor, canal, marca ou campanha). */
export default function GoalsMovedPage() {
  redirect("/comercial/metas");
}
