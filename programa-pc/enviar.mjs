#!/usr/bin/env node
// Só as Quentes 🔥 — transforma um vídeo em FIGURINHA COM SOM e manda pro seu WhatsApp ("Mensagem pra mim").
//
// Uso:
//   node enviar.mjs <video>              manda a figurinha de um vídeo do PC (ou arraste o vídeo no ENVIAR.bat)
//   node enviar.mjs <video> --inicio 2   começa no segundo 2
//   node enviar.mjs <video> --teste      só gera os arquivos, não manda nada
//   node enviar.mjs --escutar            fica ligado: mande um vídeo pra "Mensagem pra mim" com a legenda !som
//                                        e ele responde com a figurinha com som (use o ESCUTAR.bat)
//   node enviar.mjs --sair               desconecta este PC do seu WhatsApp
//   --qr                                  conecta por QR code em vez de código (se o código não funcionar)
//
// A figurinha com som são dois arquivos (figurinha .webp animada + áudio .ogg/opus) ligados dentro
// da mensagem. O WhatsApp não publicou esse formato; ele foi descoberto pela comunidade (nov/2026).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import readline from 'node:readline/promises'
import { spawn, exec } from 'node:child_process'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import ffmpegPath from 'ffmpeg-static'
import webpmux from 'node-webpmux'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestWaWebVersion, fetchLatestBaileysVersion, downloadMediaMessage, Browsers,
  generateWAMessageContent, generateMessageIDV2, jidNormalizedUser, jidDecode, normalizeMessageContent, getMediaKeys, downloadContentFromMessage, proto
} from 'baileys'
import { instalarFormatoFigurinhaComSom, capturarFigurinhasComSom, campo, campos } from './formato.mjs'

// a biblioteca de criptografia do WhatsApp (libsignal) imprime as chaves da sessão na tela: esconde isso
for (const nivel of ['log', 'info', 'warn']) {
  const original = console[nivel].bind(console)
  console[nivel] = (...a) => {
    if (typeof a[0] === 'string' && /^(Closing (open )?session|Removing old closed session|Opening session|Migrating session|Session already|Decrypted message with closed session|Failed to decrypt message with any known session|Session error)/.test(a[0])) return
    original(...a)
  }
}

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const PASTA_LOGIN = path.join(AQUI, 'login-whatsapp')
const PASTA_SAIDA = path.join(AQUI, 'ultima-figurinha')
const LIMITE_WEBP = 490 * 1024
const MAX_FIG = 6 // segundos de animação
const MAX_SOM = 10 // segundos de som
const COMANDO = '!som'
// deixa o som alto e por igual: normaliza o volume (como música de streaming, só que mais alto) e evita estourar
const FILTRO_SOM = 'loudnorm=I=-11:TP=-1:LRA=7,alimiter=limit=0.95'
// no teste do Johnny, só o formato novo (campo 134) tocou som; --simples usa o formato antigo
const MODO = process.argv.includes('--simples') ? 'simples' : '134'

// ---------------- argumentos ----------------
const args = process.argv.slice(2)
const flag = n => args.includes(n)
const valor = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d }
const inicio = Math.max(0, parseFloat(valor('--inicio', '0')) || 0)
const modoApp = flag('--app') || args.length === 0 // sem nada = abre o sistema completo no navegador
const escutar = flag('--escutar') || modoApp
let video = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--inicio')

if (flag('--sair')) {
  fs.rmSync(PASTA_LOGIN, { recursive: true, force: true })
  console.log('✅ Este PC foi desconectado. Remova também em WhatsApp > Aparelhos conectados.')
  process.exit(0)
}

let arquivos = null
if (!escutar) {
  if (!video) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    video = (await rl.question('🎬 Arraste o vídeo pra esta janela e aperte Enter: ')).trim()
    rl.close()
  }
  video = video.replace(/^["']|["']$/g, '')
  if (!fs.existsSync(video)) sair(`Não achei o arquivo: ${video}`)
  try { arquivos = await gerarArquivos(video, inicio) } catch (e) { sair(e.message) }
  if (flag('--teste')) { console.log('Modo teste: nada foi enviado.'); process.exit(0) }
}

// ---------------- conecta ----------------
if (!instalarFormatoFigurinhaComSom()) sair('Versão do Baileys incompatível. Apague a pasta node_modules e abra o SO-AS-QUENTES.bat de novo.')
// login pela metade (pareamento que falhou) atrapalha a próxima tentativa: começa do zero
try {
  const creds = JSON.parse(fs.readFileSync(path.join(PASTA_LOGIN, 'creds.json'), 'utf8'))
  if (!creds.account) fs.rmSync(PASTA_LOGIN, { recursive: true, force: true })
} catch {}
const { state, saveCreds } = await useMultiFileAuthState(PASTA_LOGIN)
const usarQR = flag('--qr')
let numero = ''
if (!state.creds.account && !usarQR && !modoApp) {
  console.log('\n📱 Primeira vez: vamos conectar este PC ao seu WhatsApp com um código.')
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  numero = (await rl.question('   Digite seu número com DDD (ex.: 21998887777): ')).replace(/\D/g, '')
  rl.close()
  if (numero.length <= 11) numero = '55' + numero
  if (numero.length < 12) sair('Número inválido. Use DDD + número, ex.: 21998887777')
}
// a "versão mais recente" do Baileys rc14 vem desatualizada e o WhatsApp recusa parear; pega a do WhatsApp Web
let version
try { const r = await fetchLatestWaWebVersion(); if (r?.version) version = r.version } catch {}
if (!version) { try { version = (await fetchLatestBaileysVersion()).version } catch {} }
let pediuCodigo = false
let qrPronto = false
let sockAtual = null
let conectado = false
let codigoAtual = null
let erroCodigo = null
let jaEnviou = false
let avisouPronto = false
const vistos = new Set()

conectar()
if (modoApp) iniciarServidor()

// ---------------- sistema no navegador ----------------
function iniciarServidor () {
  const PORTA = 3210
  const pagina = [path.join(AQUI, '..', 'index.html'), path.join(AQUI, 'index.html')].find(f => fs.existsSync(f))
  const json = (res, cod, obj) => { res.writeHead(cod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)) }
  const corpo = (req, max) => new Promise((ok, erro) => {
    const partes = []; let tam = 0
    req.on('data', c => { tam += c.length; if (tam > max) { erro(new Error('Arquivo grande demais (máx. 60 MB).')); req.destroy() } else partes.push(c) })
    req.on('end', () => ok(Buffer.concat(partes))); req.on('error', erro)
  })
  let ocupado = false
  const servidor = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x')
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        if (!pagina) return json(res, 500, { erro: 'Não achei o index.html. Baixe o ZIP completo de novo.' })
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        return res.end(fs.readFileSync(pagina))
      }
      if (url.pathname === '/api/status') {
        return json(res, 200, { app: true, conectado, codigo: codigoAtual, erroCodigo, aguardando: !conectado && !state.creds.account, ocupado, conta: conectado ? usuario(sockAtual?.user?.id) : null })
      }
      if (req.method === 'POST' && url.pathname === '/api/conectar') {
        const { numero: n } = JSON.parse((await corpo(req, 1e4)).toString() || '{}')
        let num = String(n || '').replace(/\D/g, '')
        if (num.length <= 11) num = '55' + num
        if (num.length < 12) return json(res, 400, { erro: 'Número inválido. Use DDD + número, ex.: 21998887777' })
        numero = num; codigoAtual = null; erroCodigo = null
        if (qrPronto && sockAtual) await pedirCodigo(sockAtual)
        return json(res, 200, { ok: true, codigo: codigoAtual, erroCodigo })
      }
      if (req.method === 'POST' && url.pathname === '/api/enviar') {
        if (!conectado) return json(res, 409, { erro: 'Conecte o WhatsApp primeiro.' })
        if (ocupado) return json(res, 429, { erro: 'Ainda estou terminando a figurinha anterior. Espere uns segundos.' })
        ocupado = true
        const tmp = path.join(os.tmpdir(), `so-as-quentes-${Date.now()}.bin`)
        try {
          fs.writeFileSync(tmp, await corpo(req, 60 * 1024 * 1024))
          const comeco = Math.max(0, parseFloat(url.searchParams.get('inicio')) || 0)
          const arqs = await gerarArquivos(tmp, comeco)
          await enviarFigurinha(sockAtual, meuChat(sockAtual), arqs)
          console.log('🔥 Figurinha com som enviada pelo sistema!\n')
          return json(res, 200, { ok: true, kb: Math.round(arqs.bufFig.length / 1024), segundos: arqs.segundos })
        } finally { ocupado = false; fs.rmSync(tmp, { force: true }) }
      }
      if (req.method === 'POST' && url.pathname === '/api/desconectar') {
        json(res, 200, { ok: true })
        try { await sockAtual?.logout() } catch {}
        fs.rmSync(PASTA_LOGIN, { recursive: true, force: true })
        console.log('👋 WhatsApp desconectado. Abra o SO-AS-QUENTES.bat de novo pra conectar outra vez.')
        return setTimeout(() => process.exit(0), 500)
      }
      json(res, 404, { erro: 'Não encontrado' })
    } catch (e) { console.log('❌ ' + e.message); json(res, 500, { erro: e.message }) }
  })
  servidor.on('error', e => sair(e.code === 'EADDRINUSE' ? 'O Só as Quentes já está aberto em outra janela.' : e.message))
  servidor.listen(PORTA, '0.0.0.0', () => {
    const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address)
    console.log('\n🔥 Só as Quentes está aberto!')
    console.log(`   No notebook:  http://localhost:${PORTA}`)
    for (const ip of ips) console.log(`   No celular (mesmo Wi-Fi):  http://${ip}:${PORTA}`)
    console.log('\n   Deixe esta janela aberta enquanto usa. Pra fechar, é só fechar a janela.\n')
    if (!flag('--sem-navegador')) exec(process.platform === 'win32' ? `start "" http://localhost:${PORTA}` : `xdg-open http://localhost:${PORTA}`)
  })
}

function conectar () {
  const sock = makeWASocket({
    auth: state, version, logger: pino({ level: 'silent' }),
    browser: Browsers.macOS('Chrome'), markOnlineOnConnect: false, syncFullHistory: false
  })
  sockAtual = sock
  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && usarQR) {
      console.log('\n📱 No celular: WhatsApp > Configurações > Aparelhos conectados > Conectar aparelho, e escaneie:\n')
      qrcode.generate(qr, { small: true })
    } else if (qr) {
      qrPronto = true
      if (numero && !pediuCodigo) await pedirCodigo(sock)
    }
    if (connection === 'open') {
      conectado = true; codigoAtual = null; erroCodigo = null
      if (modoApp) console.log('✅ WhatsApp conectado.')
      if (escutar && !modoApp && !avisouPronto) {
        avisouPronto = true
        console.log('\n✅ Conectado! Deixe esta janela aberta.')
        console.log(`   No celular, mande um vídeo pra "Mensagem pra mim" com a legenda ${COMANDO}`)
        console.log(`   (ou ${COMANDO} 2 pra começar no segundo 2). A figurinha com som volta na hora.\n`)
      }
      if (!escutar && !jaEnviou) {
        jaEnviou = true
        try {
          if (flag('--diagnostico')) {
            const eu = meuChat(sock)
            console.log(`\n🧪 Diagnóstico: mandando 4 mensagens pra ${eu}…`)
            await sock.sendMessage(eu, { text: '🧪 Só as Quentes — teste 1: texto' })
            await sock.sendMessage(eu, { text: 'teste 2 (abaixo): figurinha SEM som' })
            await enviarFigurinha(sock, eu, arquivos, 'mudo')
            await sock.sendMessage(eu, { text: 'teste 3 (abaixo): figurinha COM som — formato simples' })
            await enviarFigurinha(sock, eu, arquivos, 'simples')
            await sock.sendMessage(eu, { text: 'teste 4 (abaixo): figurinha COM som — formato novo' })
            await enviarFigurinha(sock, eu, arquivos, '134')
            console.log('\n🧪 Pronto. Veja em "Mensagem pra mim" quais dos testes 1 a 4 chegaram e me conte.')
            setTimeout(() => process.exit(0), 10000)
            return
          }
          await enviarFigurinha(sock, meuChat(sock), arquivos)
          console.log('\n🔥 Pronto! Abra "Mensagem pra mim" no WhatsApp, toque na figurinha pra ouvir,')
          console.log('   segure nela e toque em "Adicionar aos favoritos" pra usar em qualquer conversa.')
          setTimeout(() => process.exit(0), 8000) // dá tempo de terminar a entrega
        } catch (e) { sair('Erro ao enviar: ' + e.message) }
      }
    }
    if (connection === 'close') {
      conectado = false
      const codigo = lastDisconnect?.error?.output?.statusCode
      if (codigo === DisconnectReason.loggedOut) {
        fs.rmSync(PASTA_LOGIN, { recursive: true, force: true })
        sair('O WhatsApp desconectou este PC. Rode de novo pra escanear o QR outra vez.')
      } else {
        if (!state.creds.account && codigo !== DisconnectReason.restartRequired) pediuCodigo = false
        setTimeout(conectar, 2000) // normal logo depois de parear, ou se a internet cair
      }
    }
  })

  if (escutar) {
    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const m of messages) {
        try { await tratarMensagem(sock, m) } catch (e) { console.log('⚠️  ' + e.message) }
      }
    })
  }
}

async function pedirCodigo (sock) {
  pediuCodigo = true
  try {
    const cod = await sock.requestPairingCode(numero)
    codigoAtual = cod.slice(0, 4) + '-' + cod.slice(4)
    erroCodigo = null
    console.log('\n🔑 SEU CÓDIGO:  ' + codigoAtual + '\n')
    console.log('   No celular: WhatsApp > Configurações > Aparelhos conectados > Conectar aparelho')
    console.log('   > toque em "Conectar com número de telefone" (embaixo da câmera) e digite o código.')
    console.log('   O código vale por pouco tempo. Se expirar, gere outro.\n')
  } catch (e) {
    pediuCodigo = false
    erroCodigo = e.message
    console.log('⚠️  Não consegui gerar o código: ' + e.message)
  }
}

function meuChat (sock) { return jidNormalizedUser(sock.user.id) }
const usuario = j => (j ? jidDecode(j)?.user : undefined)
function ehMeuChat (sock, key) {
  // "Mensagem pra mim" pode vir com o número (@s.whatsapp.net) ou com o identificador interno (@lid)
  const meus = new Set([usuario(sock.user?.id), usuario(sock.user?.lid)].filter(Boolean))
  return [key.remoteJid, key.remoteJidAlt, key.participant].some(j => j && !j.endsWith('@g.us') && meus.has(usuario(j)))
}

async function tratarMensagem (sock, m) {
  if (!m.key?.fromMe || !m.message || vistos.has(m.key.id)) return
  const conteudo = normalizeMessageContent(m.message)
  const midia = conteudo?.videoMessage || conteudo?.documentMessage
  const legenda = (midia?.caption || conteudo?.imageMessage?.caption || '').trim().toLowerCase()
  if (!legenda.startsWith(COMANDO)) return
  vistos.add(m.key.id)
  const tipo = Object.keys(conteudo || {}).filter(k => k !== 'messageContextInfo').join(',')
  console.log(`👀 Vi "${legenda}" (${tipo}) na conversa ${m.key.remoteJid}`)
  if (!ehMeuChat(sock, m.key)) {
    console.log(`   Ignorei: só respondo na conversa "Mensagem pra mim". (eu = ${sock.user?.id} / ${sock.user?.lid || 'sem lid'})`)
    return
  }
  const responder = m.key.remoteJid
  if (!midia) {
    await sock.sendMessage(responder, { text: '⚠️ Só as Quentes: mande um VÍDEO com a legenda !som (não foto nem texto).' })
    console.log('   Não tinha vídeo na mensagem.')
    return
  }
  const comeco = Math.max(0, parseFloat(legenda.slice(COMANDO.length)) || 0)
  console.log(`📥 Vídeo recebido (começo ${comeco}s). Baixando…`)
  await sock.sendMessage(responder, { text: '⏳ Só as Quentes: gerando sua figurinha com som…' })
  const tmp = path.join(os.tmpdir(), `so-as-quentes-${Date.now()}.mp4`)
  try {
    fs.writeFileSync(tmp, await downloadMediaMessage(m, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage, logger: pino({ level: 'silent' }) }))
    const arqs = await gerarArquivos(tmp, comeco)
    await enviarFigurinha(sock, responder, arqs)
    console.log('🔥 Figurinha com som enviada!\n')
  } catch (e) {
    console.log('❌ ' + e.message)
    await sock.sendMessage(responder, { text: '❌ Só as Quentes: ' + e.message })
  } finally { fs.rmSync(tmp, { force: true }) }
}

// ---------------- envio ----------------
async function enviarFigurinha (sock, jid, { bufFig, bufSom, segundos }, modo = MODO) {
  const upload = sock.waUploadToServer
  console.log('⬆️  Enviando arquivos pro WhatsApp…')
  const { stickerMessage } = await generateWAMessageContent({ sticker: bufFig }, { upload })
  const { audioMessage } = await generateWAMessageContent(
    { audio: bufSom, mimetype: 'audio/ogg; codecs=opus', seconds: segundos, ptt: false }, { upload })
  // sem o streamingSidecar o WhatsApp mostra o ícone de som mas não toca o áudio
  audioMessage.streamingSidecar = await calcularSidecar(bufSom, audioMessage)
  Object.assign(stickerMessage, { isAnimated: true, width: 512, height: 512 })
  if (modo !== 'mudo') stickerMessage.__som = audioMessage // vira o campo 26 da figurinha (ver formato.mjs)
  const mensagem = { stickerMessage }
  if (modo === '134') mensagem.__embrulhar134 = true // formato novo do app oficial
  try {
    fs.mkdirSync(PASTA_SAIDA, { recursive: true })
    fs.writeFileSync(path.join(PASTA_SAIDA, 'enviada.json'), JSON.stringify({ modo, sticker: paraObjeto(proto.Message.StickerMessage, stickerMessage), audio: paraObjeto(proto.Message.AudioMessage, audioMessage) }, null, 2))
  } catch {}
  await sock.relayMessage(jid, mensagem, { messageId: generateMessageIDV2(sock.user.id) })
}

// ---------------- captura de figurinha com som de verdade (pra comparar) ----------------
function paraObjeto (Tipo, obj) {
  const o = Tipo.toObject(Tipo.fromObject(obj), { bytes: String, longs: String, defaults: false })
  return o
}
function descreverCampos (buf) {
  return campos(buf).map(([n, v]) => [n, Buffer.isBuffer(v) ? (v.length <= 40 ? 'hex:' + v.toString('hex') : `${v.length} bytes`) : v])
}
capturarFigurinhasComSom(async (c134) => {
  try {
    const agora = new Date().toISOString().replace(/[:.]/g, '-')
    const interna = campo(c134, 1)
    const bytesFig = campo(interna, 26)
    const bytesSom = campo(bytesFig, 26)
    const fig = proto.Message.StickerMessage.decode(bytesFig)
    const som = bytesSom ? proto.Message.AudioMessage.decode(bytesSom) : null
    const info = {
      quando: agora,
      campos134: descreverCampos(c134),
      camposMensagemInterna: descreverCampos(interna),
      camposFigurinha: descreverCampos(bytesFig),
      camposAudio: bytesSom ? descreverCampos(bytesSom) : null,
      figurinha: proto.Message.StickerMessage.toObject(fig, { bytes: String, longs: String }),
      audio: som ? proto.Message.AudioMessage.toObject(som, { bytes: String, longs: String }) : null
    }
    fs.mkdirSync(PASTA_SAIDA, { recursive: true })
    const base = path.join(PASTA_SAIDA, 'capturada-' + agora)
    const baixar = async (msg, tipo) => { const ch = []; for await (const c of await downloadContentFromMessage(msg, tipo)) ch.push(c); return Buffer.concat(ch) }
    try {
      const webp = await baixar(fig, 'sticker'); fs.writeFileSync(base + '.webp', webp)
      const img = new webpmux.Image(); await img.load(webp); info.exifFigurinha = img.exif ? img.exif.toString('latin1') : null
    } catch (e) { info.erroFigurinha = e.message }
    if (som) {
      try {
        const audio = await baixar(som, 'audio'); fs.writeFileSync(base + '-som.bin', audio)
        try { await ffmpeg(['-i', base + '-som.bin']) } catch (e) { info.infoAudio = (e.log || '').split('\n').filter(l => /Input|Duration|Stream/.test(l)).join('\n') }
      } catch (e) { info.erroAudio = e.message }
    }
    fs.writeFileSync(base + '.json', JSON.stringify(info, null, 2))
    console.log(`\n📦 Figurinha com som capturada! Detalhes em: ${base}.json\n`)
  } catch (e) { console.log('⚠️  Não consegui analisar a figurinha capturada: ' + e.message) }
})

// streamingSidecar: pra cada pedaço de 64 KiB do áudio criptografado, HMAC-SHA256 (cortado em 10 bytes)
// dos 16 bytes anteriores (o IV no primeiro pedaço) + o pedaço. O WhatsApp usa isso pra tocar o áudio.
async function calcularSidecar (somPuro, audioMessage) {
  const { iv, cipherKey, macKey } = await getMediaKeys(Buffer.from(audioMessage.mediaKey), 'audio')
  const cifra = crypto.createCipheriv('aes-256-cbc', cipherKey, iv)
  const ct = Buffer.concat([cifra.update(somPuro), cifra.final()])
  const mac = crypto.createHmac('sha256', macKey).update(iv).update(ct).digest().subarray(0, 10)
  const encSha = crypto.createHash('sha256').update(ct).update(mac).digest()
  if (!encSha.equals(Buffer.from(audioMessage.fileEncSha256))) throw new Error('Falha ao conferir o áudio criptografado (sidecar).')
  const ivct = Buffer.concat([iv, ct])
  const partes = []
  for (let i = 0; i < ct.length; i += 65536) {
    partes.push(crypto.createHmac('sha256', macKey).update(ivct.subarray(i, Math.min(i + 65536 + 16, ivct.length))).digest().subarray(0, 10))
  }
  return Buffer.concat(partes)
}

// ---------------- conversão (ffmpeg) ----------------
async function gerarArquivos (entrada, comeco) {
  fs.mkdirSync(PASTA_SAIDA, { recursive: true })
  const arqSom = path.join(PASTA_SAIDA, 'som.ogg')
  const arqFig = path.join(PASTA_SAIDA, 'figurinha.webp')

  console.log('🔊 Separando o som…')
  try {
    // -avoid_negative_ts make_zero: sem isso o áudio cortado pode não tocar no iPhone
    await ffmpeg(['-i', entrada, '-ss', String(comeco), '-t', String(MAX_SOM), '-vn', '-map', '0:a:0', '-map_metadata', '-1',
      '-af', FILTRO_SOM, '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', '-avoid_negative_ts', 'make_zero', arqSom])
  } catch {
    throw new Error('Esse vídeo não tem som. A figurinha com som precisa de um vídeo com áudio.')
  }
  let segundos = 0
  try { await ffmpeg(['-i', arqSom]) } catch (e) { segundos = duracaoDoLog(e.log || '') }
  segundos = Math.max(1, Math.round(segundos || MAX_SOM))

  console.log('🖼️  Montando a figurinha animada…')
  const tentativas = [[15, 70], [12, 55], [10, 45], [10, 35], [8, 30], [6, 25], [5, 20]]
  let ok = false
  for (const [fps, q] of tentativas) {
    await ffmpeg(['-ss', String(comeco), '-i', entrada, '-t', String(MAX_FIG), '-an',
      '-vf', `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:-1:-1:color=0x00000000,format=rgba`,
      '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(q), '-compression_level', '6',
      '-loop', '0', '-preset', 'picture', '-vsync', '0', arqFig])
    if (fs.statSync(arqFig).size <= LIMITE_WEBP) { ok = true; break }
  }
  if (!ok) throw new Error('Não consegui deixar a figurinha abaixo de 500 KB. Use um trecho mais curto.')

  // EXIF: dados do pacote + "sound-sha256" (hash do áudio), que liga a figurinha ao som
  const bufSom = fs.readFileSync(arqSom)
  const info = {
    'sticker-pack-id': 'so-as-quentes-' + crypto.randomBytes(6).toString('hex'),
    'sticker-pack-name': 'Só as Quentes 🔥',
    'sticker-pack-publisher': '@johnnyolima',
    emojis: ['🔥'],
    'sound-sha256': crypto.createHash('sha256').update(bufSom).digest('base64')
  }
  const json = Buffer.from(JSON.stringify(info), 'utf8')
  const cab = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0, 0, 0, 0, 0x16, 0x00, 0x00, 0x00])
  cab.writeUInt32LE(json.length, 14)
  const img = new webpmux.Image()
  await img.load(arqFig)
  img.exif = Buffer.concat([cab, json])
  await img.save(arqFig)
  const bufFig = fs.readFileSync(arqFig)
  console.log(`✅ Figurinha: ${(bufFig.length / 1024).toFixed(0)} KB · som: ${segundos} s`)
  return { bufFig, bufSom, segundos }
}

function ffmpeg (argumentos) {
  return new Promise((ok, erro) => {
    const p = spawn(ffmpegPath, ['-hide_banner', '-y', ...argumentos])
    let log = ''
    p.stderr.on('data', d => { log += d })
    p.on('error', e => erro(e))
    p.on('close', c => (c === 0 ? ok(log) : erro(Object.assign(new Error(log.split('\n').slice(-6).join('\n')), { log }))))
  })
}
function duracaoDoLog (log) {
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(log)
  return m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0
}

function sair (msg) { console.error('\n❌ ' + msg); process.exit(1) }
