import type {TaskType} from '@buddy/shared'

// ─── Keyword signals ────────────────────────────────────────────────────────

const CODE_KEYWORDS = [
	'code',
	'function',
	'debug',
	'error',
	'bug',
	'script',
	'class',
	'typescript',
	'javascript',
	'python',
	'refactor',
	'implement',
	'syntax',
	'compile',
	'module',
	'api',
	'regex',
	'algorithm',
]

const DEV_COMPLEX_KEYWORDS = [
	'architecture',
	'design pattern',
	'review',
	'refactor entire',
	'migrate',
	'scale',
	'performance',
	'security audit',
	'pull request',
	'CI/CD',
	'infrastructure',
	'deploy',
	'docker',
	'kubernetes',
]

const ANALYSIS_KEYWORDS = [
	'analyze',
	'analyse',
	'summarize',
	'summarise',
	'breakdown',
	'explain why',
	'pros and cons',
	'compare',
	'evaluate',
	'strategy',
	'research',
	'report',
	'thesis',
	'arguments',
]

const WRITING_KEYWORDS = [
	'write',
	'draft',
	'email',
	'letter',
	'essay',
	'blog',
	'article',
	'proposal',
	'documentation',
	'readme',
	'cover letter',
	'presentation',
]

const CREATIVE_KEYWORDS = [
	'story',
	'poem',
	'creative',
	'imagine',
	'brainstorm',
	'ideas',
	'fiction',
	'narrative',
	'slogan',
	'tagline',
]

const FACTUAL_KEYWORDS = [
	'what is',
	'who is',
	'when did',
	'where is',
	'define',
	'how many',
	'convert',
	'calculate',
	'formula',
	'fact',
	'search',
]

// ─── Web-search trigger patterns ────────────────────────────────────────────

const SEARCH_TRIGGER_PATTERNS: RegExp[] = [
	/\/search\b/i,
	/\bsearch(?:ing)?\s+(?:for|about)\b/i,
	/\blook(?:ing)?\s+up\b/i,
	/\bfind\s+(?:me\s+)?(?:information|info|details|news|articles?)\b/i,
	/\b(?:current|latest|recent|today(?:'s)?|right\s+now|this\s+(?:week|month|year))\b/i,
	/\b(?:news|weather|temperature|forecast|price|stock|score|standings)\b/i,
	/\bwho\s+(?:is|are|was|were)\s+(?!i\b)/i,
	/\bwhat\s+is\s+(?:the\s+)?(?:current|latest|new|recent|today)\b/i,
	/\bhow\s+much\s+(?:does|is|are|cost)\b/i,
	/\bis\s+.+\s+(?:open|closed|available|live|down|up)\b/i,
]

/**
 * Returns true when the message text suggests the user wants or needs live web data.
 * Used to decide whether to run a Tavily/Brave pre-LLM search pass.
 */
export function needsWebSearch(text: string): boolean {
	return SEARCH_TRIGGER_PATTERNS.some(re => re.test(text))
}

// ─── Product Hunt trigger patterns ──────────────────────────────────────────

const PRODUCT_HUNT_TRIGGER_PATTERNS: RegExp[] = [
	/\/ph\b/i,
	/\bproduct\s*hunt\b/i,
	/\bproducthunt\b/i,
	/\btop\s+products?\b/i,
	/\blaunches?\s+today\b/i,
	/\blaunched\s+today\b/i,
	/\btrending\s+startups?\b/i,
	/\bnew\s+startups?\b/i,
	/\bproduct\s+launc(?:h|hes)\b/i,
	/\bwhat(?:'s|'s)?\s+trending\s+on\s+ph\b/i,
]

/**
 * Returns true when the message text suggests the user wants Product Hunt data.
 * Used to decide whether to run a pre-LLM Product Hunt fetch pass.
 */
export function needsProductHuntSearch(text: string): boolean {
	return PRODUCT_HUNT_TRIGGER_PATTERNS.some(re => re.test(text))
}

// ─── Classifier ─────────────────────────────────────────────────────────────

function countMatches(text: string, keywords: string[]): number {
	const lower = text.toLowerCase()
	return keywords.filter(kw => lower.includes(kw)).length
}

function hasCode(text: string): boolean {
	return /```|`[^`]|function\s+\w|const |let |var |import |export /.test(text)
}

/**
 * Lightweight rule-based classifier.
 * Returns the most likely TaskType for the given message text.
 */
export function classifyTask(text: string): TaskType {
	// Check for explicit /use commands first.
	const useMatch = /^\/use\s+(\w+)/i.exec(text)
	if (useMatch) {
		const hint = (useMatch[1] ?? '').toLowerCase()
		if (hint === 'claude') return 'analysis'
		if (hint === 'copilot') return 'dev-complex'
		if (hint === 'gemini') return 'factual'
		if (hint === 'kilo') return 'code'
		if (hint === 'mini' || hint === 'opencode') return 'quick'
	}

	const len = text.length

	// Very short → quick
	if (len < 80 && !hasCode(text)) return 'quick'

	const scores: Partial<Record<TaskType, number>> = {
		code: countMatches(text, CODE_KEYWORDS) * 2 + (hasCode(text) ? 5 : 0),
		'dev-complex': countMatches(text, DEV_COMPLEX_KEYWORDS) * 3,
		analysis: countMatches(text, ANALYSIS_KEYWORDS) * 2 + (len > 400 ? 2 : 0),
		writing: countMatches(text, WRITING_KEYWORDS) * 2,
		creative: countMatches(text, CREATIVE_KEYWORDS) * 2,
		factual: countMatches(text, FACTUAL_KEYWORDS) * 2,
		quick: len < 200 ? 1 : 0,
	}

	const best = (Object.entries(scores) as [TaskType, number][]).reduce(
		(a, b) => (b[1] > a[1] ? b : a),
		['quick', 0] as [TaskType, number],
	)

	return best[0]
}
