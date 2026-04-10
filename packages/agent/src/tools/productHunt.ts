export interface ProductHuntPost {
	name: string
	tagline: string
	url: string
	votesCount: number
	topics: string[]
}

/**
 * Fetch Product Hunt posts via the v2 GraphQL API.
 * Pass `null` for query to get today's top posts; pass a string for keyword search.
 * Returns an empty array when keys are missing or the API fails.
 */
export async function productHuntSearch(
	query: string | null,
	apiKey: string,
	apiSecret: string,
): Promise<ProductHuntPost[]> {
	try {
		const token = await getProductHuntToken(apiKey, apiSecret)
		return query ? await searchPosts(token, query) : await getTopPosts(token)
	} catch {
		return []
	}
}

// ─── OAuth2 ──────────────────────────────────────────────────────────────────

async function getProductHuntToken(
	clientId: string,
	clientSecret: string,
): Promise<string> {
	const res = await fetch('https://api.producthunt.com/v2/oauth/token', {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({
			client_id: clientId,
			client_secret: clientSecret,
			grant_type: 'client_credentials',
		}),
	})
	if (!res.ok) {
		throw new Error(
			`PH token ${res.status}: ${await res.text().catch(() => '')}`,
		)
	}
	const data: {access_token: string} = await res.json()
	return data.access_token
}

// ─── GraphQL helpers ─────────────────────────────────────────────────────────

interface PhNode {
	name: string
	tagline: string
	url: string
	votesCount: number
	topics: {edges: {node: {name: string}}[]}
}

interface PhGqlResponse {
	data: {
		posts: {edges: {node: PhNode}[]}
	}
}

const POST_FIELDS = `name tagline url votesCount topics { edges { node { name } } }`

async function runGql(
	token: string,
	body: Record<string, unknown>,
): Promise<ProductHuntPost[]> {
	const res = await fetch('https://api.producthunt.com/v2/api/graphql', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(body),
	})
	if (!res.ok) {
		throw new Error(
			`PH GraphQL ${res.status}: ${await res.text().catch(() => '')}`,
		)
	}
	const json: PhGqlResponse = await res.json()
	return json.data.posts.edges.map(({node}) => ({
		name: node.name,
		tagline: node.tagline,
		url: node.url,
		votesCount: node.votesCount,
		topics: node.topics.edges.map(e => e.node.name),
	}))
}

async function getTopPosts(token: string): Promise<ProductHuntPost[]> {
	const today = new Date().toISOString().slice(0, 10) // "YYYY-MM-DD"
	return runGql(token, {
		query: `{
			posts(order: VOTES, first: 10, postedAfter: "${today}") {
				edges { node { ${POST_FIELDS} } }
			}
		}`,
	})
}

async function searchPosts(
	token: string,
	search: string,
): Promise<ProductHuntPost[]> {
	return runGql(token, {
		query: `query SearchPosts($search: String) {
			posts(order: VOTES, first: 10, search: $search) {
				edges { node { ${POST_FIELDS} } }
			}
		}`,
		variables: {search},
	})
}
