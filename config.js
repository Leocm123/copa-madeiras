/* =========================================================================
   CONFIGURAÇÃO — o único arquivo que você precisa editar.
   Deixe em branco para rodar em MODO DEMONSTRAÇÃO (dados só no navegador).
   Preencha com as URLs do seu projeto Neon para virar o site real.
   (Essas URLs são públicas por design — a segurança está nas regras RLS do schema.sql)
   ========================================================================= */
const CONFIG = {
  // Console do Neon → Data API (termina em /rest/v1)
  neonDataApiUrl: 'https://ep-shiny-forest-b6625cvo.apirest.c-2.sa-east-1.aws.neon.tech/neondb/rest/v1',
  // Console do Neon → Settings → Better Auth → Project Info (termina em /auth)
  neonAuthUrl: 'https://ep-shiny-forest-b6625cvo.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth',
  // Botões de login, na ordem. O Google é obrigatório (é como os admins entram).
  loginProviders: ['google'],   // para ativar o Discord depois: ['google', 'discord'] (precisa configurar no Neon)
};
