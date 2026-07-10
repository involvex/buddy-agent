export type * from './types.js'
export * from './telegram/adapter.js'
export * from './telegram/commands.js'
export * from './telegram/normalize.js'
export * from './discord/adapter.js'
export * from './slack/adapter.js'
// WhatsApp disabled: Baileys (WhatsApp Web) requires persistent Node.js + QR login — incompatible
// with Cloudflare Workers. Meta Cloud API requires a WhatsApp Business Account.
// export * from "./whatsapp/adapter.js";
