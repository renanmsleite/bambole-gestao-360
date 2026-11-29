import Link from "next/link";
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
      <p className="text-sm text-muted">404</p>
      <h1 className="text-lg font-semibold">Página não encontrada</h1>
      <Link href="/" className="mt-2 text-sm underline">Voltar para a Central</Link>
    </main>
  );
}
