## Ajustes no AppHeader (desktop + mobile)

Arquivo: `src/components/AppHeader.tsx`

1. **Desktop**: remover o avatar e o dropdown. A nav passa a iterar todos os `links` (incluindo "Meus Dados") com o mesmo estilo dos demais, e ganha um botão "Sair" (ícone `LogOut` + texto) usando exatamente as mesmas classes (`text-muted-foreground hover:text-foreground`).

2. **Mobile**: o menu já lista "Meus Dados" e "Sair" com ícone — manter como está. Remover apenas o atalho de avatar circular do header mobile (ao lado do botão de menu), pois agora o acesso ao "Meus Dados" se dá pelo próprio menu, padronizando com o desktop.

Sem mudanças em rotas, contextos ou backend.
