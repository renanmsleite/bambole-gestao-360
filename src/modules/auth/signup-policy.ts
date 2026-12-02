import "server-only";

/**
 * Cadastro público (criar conta + criar empresa). Fechado por padrão: a plataforma é
 * de uso interno e colaboradores entram por convite. Para o primeiro acesso de uma
 * instalação nova, defina ALLOW_PUBLIC_SIGNUP=true, crie a conta e remova a variável.
 * A trava definitiva está no banco (platform_settings.allow_org_creation) e no
 * Supabase Auth ("Allow new users to sign up" desligado).
 */
export const publicSignupEnabled = () => process.env.ALLOW_PUBLIC_SIGNUP === "true";
