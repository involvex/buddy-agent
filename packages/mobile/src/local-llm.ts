import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'

const MODELS_DIR_NAME = 'models'
const DEFAULT_MODEL_FILENAME = 'buddy-local.gguf'

/** Minimal subset of llama.rn context used by Buddy. */
interface LlamaSession {
	completion: (params: {
		prompt: string
		n_predict?: number
		temperature?: number
		stop?: string[]
	}) => Promise<{text: string}>
	release?: () => Promise<void>
}

type InitLlama = (opts: {
	model: string
	n_ctx?: number
	n_gpu_layers?: number
	use_mmap?: boolean
}) => Promise<LlamaSession>

let initLlamaFn: InitLlama | null | undefined
let session: LlamaSession | null = null
let loadedPath: string | null = null

function modelsDir(): string {
	const root = FileSystem.documentDirectory ?? ''
	return `${root}${MODELS_DIR_NAME}/`
}

function defaultModelUri(): string {
	return `${modelsDir()}${DEFAULT_MODEL_FILENAME}`
}

/** llama.rn wants a filesystem path, not a file:// URI. */
export function toNativeModelPath(uri: string): string {
	if (uri.startsWith('file://')) {
		return decodeURIComponent(uri.replace(/^file:\/\//, ''))
	}
	return uri
}

function tryResolveInitLlama(): InitLlama | null {
	if (initLlamaFn !== undefined) return initLlamaFn
	try {
		// Optional until native rebuild links llama.rn.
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

export async function ensureModelsDir(): Promise<string> {
	const dir = modelsDir()
	const info = await FileSystem.getInfoAsync(dir)
	if (!info.exists) {
		await FileSystem.makeDirectoryAsync(dir, {intermediates: true})
	}
	return dir
}

export function getLocalModelFileUri(customUri?: string): string {
	return customUri?.trim() || defaultModelUri()
}

export async function isLocalModelDownloaded(
	customUri?: string,
): Promise<boolean> {
	const path = getLocalModelFileUri(customUri)
	const info = await FileSystem.getInfoAsync(path)
	return info.exists === true
}

export async function getLocalModelInfo(customUri?: string): Promise<{
	exists: boolean
	uri: string
	sizeBytes: number | null
}> {
	const uri = getLocalModelFileUri(customUri)
	const info = await FileSystem.getInfoAsync(uri)
	if (!info.exists) {
		return {exists: false, uri, sizeBytes: null}
	}
	const size =
		'size' in info && typeof info.size === 'number' ? info.size : null
	return {exists: true, uri, sizeBytes: size}
}

export async function loadLocalModel(modelUri?: string): Promise<boolean> {
	const init = tryResolveInitLlama()
	if (!init) return false

	const uri = getLocalModelFileUri(modelUri)
	const info = await FileSystem.getInfoAsync(uri)
	if (!info.exists) return false

	const nativePath = toNativeModelPath(uri)
	if (loadedPath === nativePath && session) return true

	try {
		if (session?.release) await session.release()
		session = await init({
			model: nativePath,
			n_ctx: 2048,
			n_gpu_layers: 0,
			use_mmap: true,
		})
		loadedPath = nativePath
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

export function isModelLoaded(): boolean {
	return session !== null
}

export async function generateLocalReply(
	prompt: string,
	history: string,
	modelUri?: string,
): Promise<string> {
	if (!tryResolveInitLlama()) {
		return '[local] llama.rn not linked — rebuild the Android app after installing llama.rn'
	}

	const ready = await loadLocalModel(modelUri)
	if (!ready || !session) {
		return '[local] model not loaded — pick or download a GGUF in Models → LOCAL'
	}

	const fullPrompt = `${history}\nUser: ${prompt}\nAssistant:`
	try {
		const result = await session.completion({
			prompt: fullPrompt,
			n_predict: 256,
			temperature: 0.7,
			stop: ['User:', '\nUser:'],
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
): Promise<string> {
	await ensureModelsDir()
	const dest = defaultModelUri()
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
	return result.uri
}

function sanitizeFileName(name: string): string {
	const base = name.trim() || DEFAULT_MODEL_FILENAME
	const cleaned = base.replace(/[^\w.\-()+ ]+/g, '_')
	return cleaned.toLowerCase().endsWith('.gguf') ? cleaned : `${cleaned}.gguf`
}

export interface ImportResult {
	uri: string
	name: string
	sizeBytes: number | null
}

/**
 * Open the system file picker, copy the GGUF into app-private storage,
 * and return the local file:// URI (required by llama.rn / mmap).
 */
export async function pickAndImportGguf(options?: {
	onStatus?: (msg: string) => void
}): Promise<ImportResult | null> {
	const onStatus = options?.onStatus
	onStatus?.('Opening file picker…')

	const result = await DocumentPicker.getDocumentAsync({
		type: ['application/octet-stream', 'application/x-gguf', '*/*'],
		copyToCacheDirectory: true,
		multiple: false,
	})

	if (result.canceled || !result.assets?.[0]) {
		return null
	}

	const asset = result.assets[0]
	const name = sanitizeFileName(asset.name || 'model.gguf')
	if (!name.toLowerCase().endsWith('.gguf')) {
		throw new Error('Please select a .gguf model file')
	}

	onStatus?.(`Importing ${name}…`)
	await ensureModelsDir()
	const dest = `${modelsDir()}${name}`

	const existing = await FileSystem.getInfoAsync(dest)
	if (existing.exists) {
		await FileSystem.deleteAsync(dest, {idempotent: true})
	}

	await FileSystem.copyAsync({from: asset.uri, to: dest})
	await unloadLocalModel()

	const info = await FileSystem.getInfoAsync(dest)
	const sizeBytes =
		info.exists && 'size' in info && typeof info.size === 'number'
			? info.size
			: (asset.size ?? null)

	onStatus?.('Import complete')
	return {uri: dest, name, sizeBytes}
}

export function getGgufDestPath(): string {
	return defaultModelUri()
}

export function formatBytes(bytes: number | null | undefined): string {
	if (bytes == null || bytes <= 0) return '?'
	const units = ['B', 'KB', 'MB', 'GB']
	let n = bytes
	let i = 0
	while (n >= 1024 && i < units.length - 1) {
		n /= 1024
		i++
	}
	return `${n < 10 && i > 0 ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}
