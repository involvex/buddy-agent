import * as FileSystem from 'expo-file-system/legacy'

const MODEL_FILENAME = 'buddy-local.gguf'

/** Minimal subset of llama.rn context used by Buddy. */
interface LlamaSession {
	completion: (params: {
		prompt: string
		n_predict?: number
		temperature?: number
	}) => Promise<{text: string}>
	release?: () => Promise<void>
}

type InitLlama = (opts: {
	model: string
	n_ctx?: number
	n_gpu_layers?: number
}) => Promise<LlamaSession>

let initLlamaFn: InitLlama | null | undefined
let session: LlamaSession | null = null
let loadedPath: string | null = null

function getModelFileUri(): string {
	const dir = FileSystem.documentDirectory ?? ''
	return `${dir}${MODEL_FILENAME}`
}

function tryResolveInitLlama(): InitLlama | null {
	if (initLlamaFn !== undefined) return initLlamaFn
	try {
		// Optional native dependency — install llama.rn for on-device inference.
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const mod = require('llama.rn') as {initLlama?: InitLlama}
		initLlamaFn = mod.initLlama ?? null
	} catch {
		initLlamaFn = null
	}
	return initLlamaFn
}

export function isLocalLlmAvailable(): boolean {
	return tryResolveInitLlama() !== null
}

export function getLocalModelFileUri(): string {
	return getModelFileUri()
}

export async function isLocalModelDownloaded(): Promise<boolean> {
	const info = await FileSystem.getInfoAsync(getModelFileUri())
	return info.exists
}

export async function loadLocalModel(): Promise<boolean> {
	const init = tryResolveInitLlama()
	if (!init) return false

	const path = getModelFileUri()
	const info = await FileSystem.getInfoAsync(path)
	if (!info.exists) return false
	if (loadedPath === path && session) return true

	try {
		if (session?.release) await session.release()
		session = await init({model: path, n_ctx: 2048, n_gpu_layers: 0})
		loadedPath = path
		return true
	} catch {
		session = null
		loadedPath = null
		return false
	}
}

export async function unloadLocalModel(): Promise<void> {
	if (session?.release) {
		try {
			await session.release()
		} catch {
			/* ignore */
		}
	}
	session = null
	loadedPath = null
}

export async function generateLocalReply(
	prompt: string,
	history: string,
): Promise<string> {
	if (!tryResolveInitLlama()) {
		return '[local] llama.rn not installed — add the native module or use cloud mode'
	}

	const ready = await loadLocalModel()
	if (!ready || !session) {
		return '[local] model not loaded — download a GGUF in the Models tab'
	}

	const fullPrompt = `${history}\nUser: ${prompt}\nAssistant:`
	try {
		const result = await session.completion({
			prompt: fullPrompt,
			n_predict: 256,
			temperature: 0.7,
		})
		return result.text.trim() || '(empty response)'
	} catch (err) {
		return `[local] generation failed: ${String(err)}`
	}
}

export interface DownloadProgress {
	totalBytes: number
	writtenBytes: number
	percent: number
}

export async function downloadGgufModel(
	url: string,
	onProgress?: (p: DownloadProgress) => void,
): Promise<void> {
	const dest = getModelFileUri()
	const callback = onProgress
		? (data: FileSystem.DownloadProgressData) => {
				const total = data.totalBytesExpectedToWrite || 0
				const written = data.totalBytesWritten
				const percent = total > 0 ? Math.round((written / total) * 100) : 0
				onProgress({totalBytes: total, writtenBytes: written, percent})
			}
		: undefined

	const download = FileSystem.createDownloadResumable(url, dest, {}, callback)
	const result = await download.downloadAsync()
	if (!result?.uri) {
		throw new Error('Download failed')
	}
	await unloadLocalModel()
}

export function getGgufDestPath(): string {
	return getModelFileUri()
}
