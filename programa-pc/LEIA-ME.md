# Só as Quentes 🔥 — programa do PC (figurinha COM SOM)

Transforma um vídeo em **figurinha animada com som** e manda pro seu WhatsApp, em "Mensagem pra mim".

## Instalar (uma vez só)

1. Baixe o projeto: <https://github.com/johnnyolima/so-as-quentes/archive/refs/heads/main.zip> e extraia o ZIP.
2. Abra a pasta `programa-pc`.
3. Dê dois cliques em **INSTALAR.bat**. Se faltar o Node.js, ele abre o site: instale a versão **LTS** e rode o INSTALAR.bat de novo.

## Usar pelo celular (recomendado)

1. No notebook, dê dois cliques em **ESCUTAR.bat** e deixe a janela aberta.
2. Na primeira vez ele pede seu número (com DDD) e mostra um **código de 8 letras**. No celular, vá em **WhatsApp → Configurações → Aparelhos conectados → Conectar aparelho → Conectar com número de telefone** e digite o código.
   - Se o código não funcionar, feche e abra de novo (gera outro). Ainda com problema, rode `node enviar.mjs --escutar --qr` pra usar QR code.
3. No celular, faça o vídeo no site <https://johnnyolima.github.io/so-as-quentes/> (ou use qualquer vídeo com som).
4. Mande o vídeo pra **"Mensagem pra mim"** com a legenda **`!som`**.
   - `!som 3` começa no segundo 3.
5. Em segundos a figurinha com som chega na mesma conversa. Toque nela pra ouvir, segure e toque em **Adicionar aos favoritos**.

## Usar pelo PC

Dê dois cliques no **ENVIAR.bat**, escolha o vídeo na janela e aperte Enter. A figurinha com som chega em "Mensagem pra mim" no seu WhatsApp. (Também dá pra arrastar o vídeo em cima do ENVIAR.bat.)

## Desconectar

Dê dois cliques em **DESCONECTAR.bat** e remova também em WhatsApp → Aparelhos conectados.

## Limites

- Som: até 10 s. Animação: até 6 s, 512×512, até 500 KB (o programa ajusta a qualidade sozinho).
- O vídeo precisa ter som.

## ⚠️ Avisos importantes

- Usa o **Baileys**, um cliente **não oficial** do WhatsApp (o mesmo jeito do WhatsApp Web). Isso vai contra as regras do WhatsApp e **pode levar ao bloqueio do número**. Se puder, use um chip secundário.
- O formato da figurinha com som **não foi publicado pelo WhatsApp**; foi descoberto pela comunidade (nov/2026). Uma atualização do WhatsApp pode fazer parar de funcionar.
- O login fica na pasta `login-whatsapp` do seu PC. Não compartilhe essa pasta com ninguém.

## Como funciona (técnico)

A figurinha com som são dois arquivos enviados separados — a figurinha `.webp` animada e o áudio `.ogg` (Opus, mono, 48 kHz) — ligados dentro da mensagem:

```
Message.campo134 { campo1: Message { stickerMessage { ..., campo26: AudioMessage } } }
```

O EXIF da figurinha leva `"sound-sha256"` (SHA-256 em base64 do áudio). O Baileys ainda não conhece esses campos, então `formato.mjs` ensina o codificador a gravá-los.
