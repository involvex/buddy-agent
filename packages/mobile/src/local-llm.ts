import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'
import {Platform} from 'react-native'

const MODELS_DIR_NAME = 'models'
const DEFAULT_MODEL_FILENAME = 'buddy-local.gguf'
/**
 * Keep KV cache tiny on phones. Larger n_ctx often makes llama_init_from_model
 * return a null context → SIGSEGV in older llama.rn (missing null check).
 */
const DEFAULT_N_CTX = 256
const MIN_GGUF_BYTES = 1_000_000
/** Soft warn — huge GGUFs frequently OOM during init on mid-range phones. */
const WARN_GGUF_BYTES = 800_000_000

/** Minimal subset of llama.rn context used by Buddy. */
interface LlamaSession {
	completion: (
		params: {
			prompt: string
			n_predict?: number
			temperature?: number
			stop?: string[]
		},
		onToken?: (data: {token: string}) => void,
	) => Promise<{text: string}>
	release?: () => Promise<void>
}

type InitLlama = (
	opts: {
		model: string
		n_ctx?: number
		n_gpu_layers?: number
		n_batch?: number
		n_threads?: number
		use_mmap?: boolean
		use_mlock?: boolean
		use_progress_callback?: boolean
		no_extra_bufts?: boolean
	},
	onProgress?: (progress: number) => void,
) => Promise<LlamaSession>

type LoadLlamaModelInfo = (path: string) => Promise<Record<string, unknown>>

interface LlamaModule {
	initLlama?: InitLlama
	loadLlamaModelInfo?: LoadLlamaModelInfo
	releaseAllLlama?: () => Promise<void>
}

export type LoadModelResult =
	| {ok: true; path: string; info?: Record<string, unknown>}
	| {ok: false; error: string}

let llamaMod: LlamaModule | null | undefined
let session: LlamaSession | null = null
let loadedPath: string | null = null
let loadInFlight: Promise<LoadModelResult> | null = null

function modelsDir(): string {
	const root = FileSystem.documentDirectory ?? ''
	return `${root}${MODELS_DIR_NAME}/`
}

function defaultModelUri(): string {
	return `${modelsDir()}${DEFAULT_MODEL_FILENAME}`
}

/**
 * Normalize to the form llama.rn expects before it strips `file://`
 * (`file:///data/...` → native strips to `/data/...`).
 */
export function toLlamaModelUri(uri: string): string {
	const trimmed = uri.trim()
	if (!trimmed) return trimmed
	if (trimmed.startsWith('file://')) return trimmed
	if (trimmed.startsWith('/')) return `file://${trimmed}`
	return trimmed
}

function tryResolveLlama(): LlamaModule | null {
	if (llamaMod !== undefined) return llamaMod
	try {
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		llamaMod = require('llama.rn') as LlamaModule
	} catch {
		llamaMod = null
	}
	return llamaMod
}

export function isLocalLlmAvailable(): boolean {
	return tryResolveLlama()?.initLlama != null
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

function isMmprojFile(uriOrName: string): boolean {
	const base = uriOrName.split(/[/\\]/).pop()?.toLowerCase() ?? ''
	return base.startsWith('mmproj') || base.includes('mmproj-')
}

async function validateGgufFile(uri: string): Promise<
	| {
			ok: true
			sizeBytes: number
	  }
	| {ok: false; error: string}
> {
	if (isMmprojFile(uri)) {
		return {
			ok: false,
			error:
				'This file is an mmproj (vision projector), not a chat model. Pick a real Instruct GGUF (e.g. qwen2.5-0.5b-instruct-q4_k_m.gguf).',
		}
	}
	const info = await FileSystem.getInfoAsync(uri)
	if (!info.exists) {
		return {ok: false, error: `Model file missing:\n${uri}`}
	}
	const size = 'size' in info && typeof info.size === 'number' ? info.size : 0
	if (size > 0 && size < MIN_GGUF_BYTES) {
		return {
			ok: false,
			error: `File too small (${formatBytes(size)}) — import may have failed. Re-pick the .gguf.`,
		}
	}
	return {ok: true, sizeBytes: size}
}

/**
 * Load GGUF into llama.rn. Native crashes cannot be caught — validate first,
 * probe with loadLlamaModelInfo, use a small n_ctx, and pass a progress callback.
 */
export async function loadLocalModel(
	modelUri?: string,
	options?: {onProgress?: (percent: number) => void; nCtx?: number},
): Promise<LoadModelResult> {
	if (loadInFlight) return loadInFlight

	loadInFlight = (async (): Promise<LoadModelResult> => {
		const mod = tryResolveLlama()
		const init = mod?.initLlama
		if (!init) {
			return {
				ok: false,
				error: 'llama.rn is not linked — rebuild the Android app',
			}
		}

		const uri = getLocalModelFileUri(modelUri)
		const check = await validateGgufFile(uri)
		if (!check.ok) return check

		const modelPath = toLlamaModelUri(uri)
		if (loadedPath === modelPath && session) {
			return {ok: true, path: modelPath}
		}

		try {
			if (session?.release) await session.release()
			session = null
			loadedPath = null

			const nCtx = options?.nCtx ?? DEFAULT_N_CTX
			// Prefer absolute filesystem path for Android JNI (some builds mishandle file://).
			const nativePath =
				Platform.OS === 'android' && modelPath.startsWith('file://')
					? modelPath.replace(/^file:\/\//, '')
					: modelPath

			// Probe header before full init (avoids some native crash paths).
			let info: Record<string, unknown> | undefined
			if (mod.loadLlamaModelInfo) {
				try {
					info = await mod.loadLlamaModelInfo(nativePath)
				} catch (err) {
					return {
						ok: false,
						error: `Invalid GGUF (info probe failed): ${String(err)}`,
					}
				}
			}

			if (check.sizeBytes > WARN_GGUF_BYTES) {
				return {
					ok: false,
					error: `Model is ${formatBytes(check.sizeBytes)} — too large for safe on-device init on most phones. Use a ≤0.5B–1B Q4 GGUF (under ~800 MB).`,
				}
			}

			session = await init(
				{
					model: nativePath,
					n_ctx: nCtx,
					n_batch: Math.min(128, nCtx),
					n_threads: 2,
					n_gpu_layers: 0,
					// mmap can fault on some OEM kernels / SAF-copied files.
					use_mmap: false,
					use_mlock: false,
					use_progress_callback: true,
					// Avoid dotprod weight-repack path that has crashed on some SoCs.
					no_extra_bufts: true,
				},
				percent => options?.onProgress?.(Math.round(percent * 100)),
			)
			loadedPath = modelPath
			return {ok: true, path: modelPath, info}
		} catch (err) {
			session = null
			loadedPath = null
			return {
				ok: false,
				error: `Load failed: ${String(err)}. Use a tiny Q4 GGUF (e.g. Qwen2.5-0.5B). Native crashes cannot be caught — avoid LOAD if the app died before.`,
			}
		}
	})()

	try {
		return await loadInFlight
	} finally {
		loadInFlight = null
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
	_modelUri?: string,
): Promise<string> {
	if (!tryResolveLlama()?.initLlama) {
		return '[local] llama.rn not linked — rebuild the Android app after installing llama.rn'
	}

	// Never auto-init here — initLlama can SIGSEGV the whole process.
	// User must tap LOAD on the Models screen first.
	if (!session) {
		return '[local] Model not loaded. Open Agents → Models, tap LOAD, then chat. (Auto-load is disabled to avoid native crashes.)'
	}

	const fullPrompt = `${history}\nUser: ${prompt}\nAssistant:`
	try {
		const result = await session.completion({
			prompt: fullPrompt,
			n_predict: 128,
			temperature: 0.7,
			stop: ['User:', '\nUser:', '<|im_end|>', '</s>'],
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
		// Large GGUFs: avoid double-copy into cache when possible; FileSystem still
		// needs a readable URI — true is more reliable across SAF providers.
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
	if (isMmprojFile(name) || isMmprojFile(asset.name || '')) {
		throw new Error(
			'That file is an mmproj projector (vision), not a language model. Select an Instruct GGUF instead (name usually contains instruct / Q4).',
		)
	}

	onStatus?.(`Importing ${name} (large files take a while)…`)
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

	if (asset.size && sizeBytes && Math.abs(asset.size - sizeBytes) > 1024) {
		throw new Error(
			`Import size mismatch (source ${formatBytes(asset.size)} vs ${formatBytes(sizeBytes)}). Retry pick.`,
		)
	}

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
