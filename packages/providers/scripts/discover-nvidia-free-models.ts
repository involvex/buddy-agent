/**
 * One-off helper: discover NVIDIA chat models with a free hosted endpoint.
 * NVIDIA's /v1/models API does not expose free-tier metadata, so we check
 * build.nvidia.com model pages for "Free Endpoint" + "Available".
 *
 * Usage: bun packages/providers/scripts/discover-nvidia-free-models.ts
 */

const MODELS_URL = 'https://integrate.api.nvidia.com/v1/models'
const BUILD_BASE = 'https://build.nvidia.com'

const NON_CHAT_PATTERNS =
	/(embed|rerank|parse|ocr|detect|translate|whisper|vila|nvclip|deplot|bge-m3|reward|tts|asr|canary|chatterbox|magpie|megatron|gliner|fluent|fidelity|fourcastnet|diffdock|alphafold|esmfold|esm2|evo2|boltz|genmol|molmim|msa-search|eyecontact|lipsync|cuopt|flux|cosmos-transfer|speaker|bevformer|nemoretriever|nv-embed|nvclip|arctic-embed|jailbreak|content-safety|topic-control|safety-guard|graphic-elements|page-elements|table-structure|ising-calibration)/i

function isLikelyChatModel(id: string): boolean {
	if (NON_CHAT_PATTERNS.test(id)) return false
	return /(instruct|chat|llama|nemotron|gpt-oss|minimax|deepseek|mistral|mixtral|ministral|phi|gemma|qwen|glm|kimi|step|sarvam|yi-large|jamba|granite|codellama|seed-oss|zamba|palmyra|solar|stockmark|dracarys|sea-lion|diffusiongemma|neva|cosmos-reason|nemotron|gpt-oss|writer\/)/i.test(
		id,
	)
}

async function hasFreeEndpoint(modelId: string): Promise<boolean> {
	try {
		const url = `${BUILD_BASE}/${modelId}`
		const res = await fetch(url, {signal: AbortSignal.timeout(20_000)})
		if (!res.ok) return false
		const html = await res.text()
		return html.includes('Free Endpoint') && html.includes('>Available</span>')
	} catch {
		return false
	}
}

interface ModelsResponse {
	data?: {id: string}[]
}

async function main(): Promise<void> {
	const res = await fetch(MODELS_URL, {signal: AbortSignal.timeout(30_000)})
	if (!res.ok) throw new Error(`Failed to fetch models: ${res.status}`)
	const body = (await res.json()) as ModelsResponse
	const candidates = (body.data ?? [])
		.map(m => m.id)
		.filter(isLikelyChatModel)
		.sort()

	const free: string[] = []
	const concurrency = 3
	for (let i = 0; i < candidates.length; i += concurrency) {
		const batch = candidates.slice(i, i + concurrency)
		const results = await Promise.all(
			batch.map(async id => ({id, free: await hasFreeEndpoint(id)})),
		)
		for (const r of results) {
			if (r.free) free.push(r.id)
			process.stderr.write(`${r.free ? '✓' : '·'} ${r.id}\n`)
		}
	}

	console.log(JSON.stringify(free, null, 2))
	process.stderr.write(`\nFound ${free.length} free chat models\n`)
}

await main()
