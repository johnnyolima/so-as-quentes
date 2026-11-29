# Só as Quentes 🔥 — figurinha COM SOM pro WhatsApp

Um sistema só: o editor de figurinhas + o envio com som direto pro seu WhatsApp.

## Como usar

1. Baixe o projeto: <https://github.com/johnnyolima/so-as-quentes/archive/refs/heads/main.zip> e extraia o ZIP.
2. Dê dois cliques em **SO-AS-QUENTES.bat** (na pasta principal).
   - Na primeira vez ele instala o que precisa. Se faltar o Node.js, ele abre o site: instale a versão **LTS** e abra o .bat de novo.
3. O editor abre no navegador. No topo, conecte o WhatsApp **uma vez**: digite seu número, toque em **Gerar código de conexão** e, no celular, vá em
   **WhatsApp → Configurações → Aparelhos conectados → Conectar aparelho → Conectar com número de telefone** e digite o código.
4. Escolha o vídeo, corte, enfeite e toque em **Gerar e mandar COM SOM pro WhatsApp**.
5. A figurinha chega em **"Mensagem pra mim"**. Toque pra ouvir, segure → **Adicionar aos favoritos**.

### Pelo celular

Com o SO-AS-QUENTES.bat aberto no notebook, abra no celular o endereço que aparece na janela (ex.: `http://192.168.0.10:3210`).
O celular precisa estar no **mesmo Wi-Fi**. Se o Windows perguntar sobre o firewall, clique em **Permitir**.

Também funciona mandando um vídeo pra "Mensagem pra mim" com a legenda **`!som`** (ou `!som 3` pra começar no segundo 3).

## Limites

- Som: até 10 s. Animação: até 6 s, 512×512, até 500 KB (a qualidade é ajustada sozinha).
- O vídeo precisa ter som.

## ⚠️ Avisos importantes

- Usa o **Baileys**, um cliente **não oficial** do WhatsApp (mesmo jeito do WhatsApp Web). Isso vai contra as regras do WhatsApp e **pode levar ao bloqueio do número**.
- O formato da figurinha com som **não foi publicado pelo WhatsApp**; foi descoberto pela comunidade (nov/2026). Uma atualização pode fazer parar de funcionar.
- O login fica na pasta `programa-pc/login-whatsapp`. Não compartilhe essa pasta. Pra desconectar, use o botão **Desconectar este PC** no editor.

## Pelo terminal (opcional)

```
node enviar.mjs                           abre o sistema no navegador (o mesmo que o .bat)
node enviar.mjs video.mp4                 manda a figurinha de um vídeo
node enviar.mjs video.mp4 --teste         só gera os arquivos em ultima-figurinha/
node enviar.mjs video.mp4 --diagnostico   manda 4 testes (texto, sem som, com som simples, com som formato novo)
node enviar.mjs --sair                    desconecta
```

## Como funciona (técnico)

A figurinha com som são dois arquivos enviados separados — a figurinha `.webp` animada e o áudio `.ogg` (Opus, mono, 48 kHz) —
com o áudio dentro da figurinha, embrulhada no campo novo 134: `Message.campo134 { campo1: Message { stickerMessage { ..., campo26: AudioMessage } } }` (`--simples` manda sem o embrulho). O EXIF da figurinha leva
`"sound-sha256"` (SHA-256 em base64 do áudio). O Baileys ainda não conhece esse campo, então `formato.mjs` ensina o codificador a gravá-lo.
