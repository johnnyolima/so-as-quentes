// Ensina o Baileys a gravar a figurinha com som (campos que ele ainda não conhece).
// Formato simples: Message { stickerMessage { ..., campo26: AudioMessage } }
// Formato embrulhado (opcional): Message.campo134 { campo1: Message { stickerMessage { ..., campo26: AudioMessage } } }
import { proto } from 'baileys'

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
