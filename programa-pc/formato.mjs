// Ensina o Baileys a gravar a figurinha com som (campos que ele ainda não conhece).
// Formato simples: Message { stickerMessage { ..., campo26: AudioMessage } }
// Formato embrulhado (opcional): Message.campo134 { campo1: Message { stickerMessage { ..., campo26: AudioMessage } } }
import { proto } from 'baileys'
import protobuf from 'protobufjs/minimal.js'

let instalado = false
export function instalarFormatoFigurinhaComSom () {
  if (instalado) return true
  instalado = true
  const Sticker = proto.Message.StickerMessage
  const Msg = proto.Message
  if (typeof Sticker.encode !== 'function' || typeof Msg.encode !== 'function') {
    return false
  }
  // StickerMessage campo 26 = AudioMessage completo
  const codStickerOriginal = Sticker.encode
  Sticker.encode = function (m, w) {
    w = codStickerOriginal.call(this, m, w)
    if (m && m.__som) Msg.AudioMessage.encode(m.__som, w.uint32((26 << 3) | 2).fork()).ldelim()
    return w
  }
  // Message campo 134 { campo 1: Message { stickerMessage } } — como o app oficial envia
  const codMsgOriginal = Msg.encode
  Msg.encode = function (m, w) {
    if (!m || !m.__embrulhar134) return codMsgOriginal.call(this, m, w)
    const { stickerMessage, __embrulhar134, ...resto } = m
    w = codMsgOriginal.call(this, resto, w)
    w.uint32((134 << 3) | 2).fork()
    codMsgOriginal.call(this, { stickerMessage }, w.uint32((1 << 3) | 2).fork()).ldelim()
    return w.ldelim()
  }
  return true
}

// lê os campos de primeiro nível de uma mensagem protobuf: [[numero, bytes|valor], ...]
export function campos (buf) {
  const r = protobuf.Reader.create(buf); const out = []
  while (r.pos < r.len) {
    const t = r.uint32(); const n = t >>> 3; const tipo = t & 7
    if (tipo === 2) out.push([n, Buffer.from(r.bytes())])
    else if (tipo === 0) out.push([n, Number(r.uint64())])
    else if (tipo === 5) out.push([n, r.fixed32()])
    else if (tipo === 1) out.push([n, String(r.fixed64())])
    else r.skipType(tipo)
  }
  return out
}
export const campo = (buf, n) => campos(buf).find(c => c[0] === n)?.[1]

// avisa quando chegar uma mensagem com o campo 134 (figurinha com som feita pelo app oficial)
let aoCapturar = null
let ganchoInstalado = false
export function capturarFigurinhasComSom (callback) {
  aoCapturar = callback
  if (ganchoInstalado) return
  ganchoInstalado = true
  const Msg = proto.Message
  const original = Msg.decode
  Msg.decode = function (r, l, e) {
    if (!(r instanceof protobuf.Reader)) r = protobuf.Reader.create(r)
    const ini = r.pos; const fim = l === undefined ? r.len : r.pos + l
    const m = original.call(this, r, l, e)
    try {
      if (aoCapturar) { const c134 = campo(r.buf.subarray(ini, fim), 134); if (c134) aoCapturar(c134) }
    } catch {}
    return m
  }
}
