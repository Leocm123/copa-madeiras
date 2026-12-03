# Copa Madeiras 1v1 — site do campeonato

HTML + CSS + JS puro, sem build:
- `index.html` — o site (chave, jogadores, premiação, inscrição, painel do admin)
- `overlay.html` — overlay da live (OBS / TikTok LIVE Studio) e o editor de layout
- `controle.html` — Mesa de controle (celular) para o moderador e os admins operarem o placar
- `migracao-moderador.sql` — adiciona o papel de moderador num banco já criado
- `migracao-convites.sql` — adiciona os links de convite (rode depois da de moderador)
- `config.js` — **o único arquivo que você edita** (URLs do Neon)
- `core.js` — código compartilhado entre site e overlay
- `schema.sql` — banco (Neon/Postgres), regras de segurança e check-in
Imagens: `logo-copa.webp` / `logo-copa.png` (brasão do campeonato, fundo transparente), `favicon.png`, `banner.webp` (topo), `trofeu.webp` (pódio e campeão) e `compartilhar.jpg` (prévia do link no WhatsApp/Discord).

Campeonato: **sábado, 19/12**. Check-in das 19h às 19h45 (o jogador confirma pelo próprio site), batalhas às 20h, confrontos até 7 vitórias, prêmio de 1.500 V-Bucks para o campeão. Tudo isso já vem configurado e dá pra mudar no painel.

- **Sem configurar nada** → roda em **modo demonstração** (dados no navegador, botões "Entrar como Admin / Jogador"). Bom para a reunião de alinhamento.
- **Com o Neon configurado** → site real: login com Google/Discord, banco compartilhado e placar atualizando sozinho para quem está assistindo.

## O que tem

| Quem | O que pode fazer |
|---|---|
| Visitante (sem login) | Ver chave, placares, partidas ao vivo, confirmados, lista de espera, premiação e regras |
| Jogador logado | Se inscrever (**1 inscrição por conta** + nick único), ver o próprio status, cancelar enquanto está pendente |
| Admin | Aprovar / recusar / mandar para a espera, adicionar jogadores manualmente, check-in das 19h, sortear ou montar a chave, lançar placar, marcar "ao vivo", vitória, W.O., **substituir ausente pelo 1º da lista de espera**, ordenar a fila, editar data, horários, premiação, regras e link da live, abrir/fechar inscrições |

Regras de segurança ficam no banco (RLS), não só na tela: visitante não escreve nada, jogador só cria a própria inscrição como "pendente" e só enquanto as inscrições estão abertas, e só o admin mexe na chave. O Discord de contato só o admin e o próprio jogador enxergam.

## Colocar no ar (Neon + GitHub + Vercel, tudo grátis)

1. **Neon** — crie um projeto em neon.com (região São Paulo, se aparecer na lista).
   - No projeto, ative **Auth** (Managed Better Auth).
   - Ative o **Data API**, escolhendo **Neon Auth** como provedor de autenticação.
   - **SQL Editor** → cole o `schema.sql` inteiro → **Run**.
2. **Copie duas URLs** para o `config.js`:
   - `neonDataApiUrl`: página **Data API** (termina em `/rest/v1`).
   - `neonAuthUrl`: **Settings → Better Auth → Project Info** (termina em `/auth`).
   São públicas por design: a segurança está nas regras do `schema.sql`. **Nunca** coloque a connection string (`postgresql://…` com senha) no site.
3. **GitHub** — suba a pasta num repositório.
4. **Vercel** — *Add New → Project* → importe o repositório → Framework **Other**, sem build → **Deploy**.
5. **Domínio confiável** — no Neon, em Auth, adicione a URL da Vercel (ex.: `https://copa-madeiras.vercel.app`) em **Trusted domains**. Se o Data API tiver lista de origens (CORS), adicione a mesma URL.
6. **Login**:
   - **Google**: o Neon já vem com credenciais de teste do Google. Para o dia do campeonato, crie as suas no Google Cloud (OAuth client "Web") e cole no Neon → Auth → OAuth providers → Google. Use a URL de retorno que o próprio Neon mostra nessa tela.
   - **Discord**: discord.com/developers → New Application → OAuth2 → adicione a URL de retorno que o Neon mostra → copie Client ID e Secret para Neon → Auth → OAuth providers → Discord.
   - Só quer Google? Deixe `loginProviders: ['google']` no `config.js`.
7. **Virar admin** — o Rapha (`madcatlink@gmail.com`) e você (`leonardocamilottimoreno@gmail.com`) entram uma vez com *Entrar com Google*. Depois rode no SQL Editor o bloco "TORNAR ADMIN" do final do `schema.sql`.
8. **Os 15 que já estão no bracket** — Painel → "Adicionar jogador" para cada um, depois "Montar na ordem" ou "Sortear chave".

### Como o site se atualiza (Neon não tem tempo real nativo)
A página consulta o banco sozinha:
- **No dia do campeonato** (de 1h antes do check-in até 6h depois da 1ª batalha): o site a cada 5 s e o overlay a cada 2 s.
- **Fora disso:** o site a cada 6 min e só com a aba aberta, o overlay a cada 10 s.
- Quando você mesmo muda algo, a sua tela atualiza na hora.

Assim o banco "dorme" quando ninguém está olhando e não gasta a cota grátis (100 horas de computação por mês). O plano grátis do Neon **não pausa** o projeto por inatividade: ele só desliga a computação e liga de novo em milissegundos na próxima visita.

## Dia do campeonato

- **19h–19h45** — jogadores e reservas confirmam presença no site (botão "Confirmar presença"). No painel, marque à mão quem foi adicionado sem conta.
- **19h45** — alguém da chave não confirmou? Clique no confronto → **Trocar** → entra o primeiro reserva *online* (o ausente fica como "Ausente").
- **20h** — clique no confronto → "Ao vivo agora". Enquanto ele roda, a faixa "Rolando agora" mostra botões **+1 / −1** para cada lado. Quando alguém chega a 7, o site fecha o confronto e avança o vencedor sozinho.
- W.O. ou erro: clique no confronto → "W.O. para…" ou "Desfazer resultado".
- Live: no painel há um campo para o link do TikTok e outro para o do YouTube. Se a live cair e voltar com outro link, é só trocar ali e o site atualiza para todo mundo.

## Overlay da live

Painel do admin → **Overlay da live** → "Editar overlay horizontal" ou "vertical".

- **Peças:** placar do confronto ao vivo (com barrinhas até 7), "a seguir", check-in (só aparece na janela de check-in, com contagem regressiva e quem já confirmou), rodada atual, faixa de informações, troféu e alertas automáticos (vitória, W.O., reserva entrou, campeão).
- **Editor:** arraste cada peça, puxe o canto amarelo para redimensionar, ligue/desligue peças e clique em **Salvar layout**. A live atualiza na hora. Dá para carregar um print da live como fundo para encaixar sem cobrir o HUD do jogo. No vertical, as áreas vermelhas mostram onde a interface do TikTok costuma ficar.
- **Um link por peça (recomendado):** Painel → Overlay da live → **Links por peça** (ou no editor, "Links separados"). Cada peça vira uma fonte de navegador própria, que você posiciona, redimensiona e liga/desliga por cena no OBS/TikTok LIVE Studio. A peça acompanha a largura da fonte; o tamanho sugerido já cobre o maior caso. Formato: `overlay.html#peca-placar` (placar, proximos, checkin, rodada, info, marca, alerta). Acrescente `-exemplo` (`#peca-placar-exemplo`) para ver com dados fictícios.
- **Ou a cena inteira numa fonte só:** copie o link mostrado no editor.
  - OBS: Fontes → + → **Navegador** → cole o link → 1920×1080 (ou 1080×1920 no vertical).
  - TikTok LIVE Studio: Adicionar fonte → **Link** → cole o link.
  - Live feita só pelo app do celular não aceita overlay; precisa transmitir pelo computador.
- O overlay não precisa de login: ele só lê os dados. Quem opera o placar é o admin, pelo site (botões +1/−1 na faixa "Rolando agora"), de preferência pelo celular de outra pessoa, já que o Rapha estará espectando.

## Mesa de controle e moderador

`copa-madeiras.vercel.app/controle.html` (ou o botão **Mesa de controle** no topo do site, para quem tem acesso).

- **Quem acessa:** admins e o moderador. O moderador põe confronto ao vivo, soma/corrige pontos, fecha o confronto ao chegar a 7 (com confirmação), dá W.O., marca check-in e troca ausente por reserva. Não aprova inscrições, não apaga jogadores, não edita nicks nem configurações (isso é garantido no banco, não só na tela).
- **Adicionar o moderador:** ele entra uma vez no site com o Google; depois um admin vai em Painel → **Moderador e Mesa de controle** → coloca o e-mail → Adicionar.
- **Banco já criado antes disso?** Rode `migracao-moderador.sql` uma vez no SQL Editor. (Quem rodar o `schema.sql` do zero já recebe tudo.)
- Fica bom deixar a Mesa aberta no celular durante a live: ela mantém a tela acesa e atualiza sozinha a cada poucos segundos.

## Convites para jogadores cadastrados pelo admin

Quem você adiciona pelo Painel fica "sem conta". Para a pessoa ter acesso ao próprio jogador (ver status, fazer check-in sozinha):

1. Painel → tabela de jogadores → **Convite** no jogador.
2. Copie o link (ou a mensagem pronta) e mande **no privado** para essa pessoa.
3. Ela abre, entra com o Google e confirma "Sou FULANO". A conta fica ligada ao jogador.

O link funciona uma vez; gerar de novo invalida o anterior. Digitar o mesmo nick numa inscrição nova **não** liga nada: o banco recusa nick repetido. Banco criado antes? Rode `migracao-convites.sql`.
