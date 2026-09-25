/** Hugging Face Hub helpers for browsing GGUF chat models. */

export interface HfModelHit {
	id: string
	downloads: number
	likes: number
	tags: string[]
}

export interface HfGgufFile {
	repoId: string
	path: string
	size: number
	downloadUrl: string
}

function authHeaders(token?: string): Record<string, string> {
	const t = token?.trim()
	if (!t) return {Accept: 'application/json'}
	return {
		Accept: 'application/json',
		Authorization: `Bearer ${t}`,
	}
}

/**
 * Search the Hub for GGUF-tagged models (text-generation / Instruct preferred via query).
 */
export async function searchHfGgufModels(
	query: string,
	token?: string,
	limit = 20,
): Promise<HfModelHit[]> {
	const q = query.trim() || 'instruct gguf'
	const params = new URLSearchParams({
		search: q,
		filter: 'gguf',
		sort: 'downloads',
		direction: '-1',
		limit: String(Math.min(50, Math.max(1, limit))),
	})
	const res = await fetch(`https://huggingface.co/api/models?${params}`, {
		headers: authHeaders(token),
	})
	if (!res.ok) {
		const body = await res.text().catch(() => '')
		throw new Error(
			res.status === 401
				? 'HF token rejected (401) — check Settings → HF token'
				: `HF search failed (${res.status}): ${body.slice(0, 160)}`,
		)
	}
	const raw = (await res.json()) as Array<{
		id?: string
		modelId?: string
		downloads?: number
		likes?: number
		tags?: string[]
	}>
	return raw
		.map(m => ({
			id: m.id ?? m.modelId ?? '',
			downloads: m.downloads ?? 0,
			likes: m.likes ?? 0,
			tags: m.tags ?? [],
		}))
		.filter(m => m.id.length > 0)
}

interface HfTreeEntry {
	type?: string
	path?: string
	size?: number
}

/**
 * List `.gguf` files in a model repo (skips mmproj / projector adapters by default).
 */
export async function listHfGgufFiles(
	repoId: string,
	token?: string,
	opts?: {includeMmproj?: boolean},
): Promise<HfGgufFile[]> {
	const id = repoId.trim()
	if (!id) return []
	const res = await fetch(
		`https://huggingface.co/api/models/${encodeURIComponent(id)}/tree/main?recursive=true`,
		{headers: authHeaders(token)},
	)
	if (!res.ok) {
		const body = await res.text().catch(() => '')
		throw new Error(
			res.status === 401
				? 'HF token required for this gated/private repo'
				: `HF tree failed (${res.status}): ${body.slice(0, 160)}`,
		)
	}
	const entries = (await res.json()) as HfTreeEntry[]
	const includeMmproj = opts?.includeMmproj === true
	return entries
		.filter(e => {
			if (e.type !== 'file' || !e.path?.toLowerCase().endsWith('.gguf')) {
				return false
			}
			const lower = e.path.toLowerCase()
			if (
				!includeMmproj &&
				(lower.includes('mmproj') || lower.includes('projector'))
			) {
				return false
			}
			return true
		})
		.map(e => ({
			repoId: id,
			path: e.path!,
			size: e.size ?? 0,
			downloadUrl: `https://huggingface.co/${id}/resolve/main/${e.path}`,
		}))
		.sort((a, b) => a.size - b.size)
}

export function formatHfDownloads(n: number): string {
	if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
	if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
	return String(n)
}
