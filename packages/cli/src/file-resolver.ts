import {readFileSync, statSync} from 'node:fs'
import {extname, resolve} from 'node:path'

export interface FileReference {
	original: string
	resolvedPath: string
	content: string
	size: number
	isBinary: boolean
	error?: string
}

const FILE_REF_RE = /@([^\s]+)/g

const TEXT_EXTENSIONS = new Set([
	'.txt',
	'.md',
	'.json',
	'.js',
	'.jsx',
	'.ts',
	'.tsx',
	'.html',
	'.css',
	'.scss',
	'.xml',
	'.yaml',
	'.yml',
	'.toml',
	'.ini',
	'.cfg',
	'.conf',
	'.sh',
	'.bash',
	'.zsh',
	'.fish',
	'.ps1',
	'.py',
	'.rb',
	'.go',
	'.rs',
	'.java',
	'.kt',
	'.swift',
	'.c',
	'.cpp',
	'.h',
	'.hpp',
	'.cs',
	'.php',
	'.sql',
	'.graphql',
	'.gql',
	'.graphqls',
	'.proto',
	'.env',
	'.gitignore',
	'.dockerignore',
	'.editorconfig',
	'.eslintrc',
	'.prettierrc',
	'.tsconfig',
])

function isTextFile(filePath: string): boolean {
	const ext = extname(filePath).toLowerCase()
	return TEXT_EXTENSIONS.has(ext)
}

export function formatBytes(bytes: number): string {
	if (bytes === 0) return '0 B'
	const units = ['B', 'KB', 'MB', 'GB']
	const i = Math.floor(Math.log2(bytes) / 10)
	return `${(bytes / 1024 ** i).toFixed(1)} ${units[i]}`
}

function resolvePath(ref: string): string {
	if (ref.startsWith('/') || /^[a-zA-Z]:/.test(ref)) {
		return ref
	}
	return resolve(process.cwd(), ref)
}

function readFileContent(
	filePath: string,
	maxSize: number,
): {content: string; isBinary: boolean; size: number} | {error: string} {
	try {
		const stats = statSync(filePath)
		if (!stats.isFile()) {
			return {error: 'Not a file'}
		}

		if (stats.size > maxSize) {
			return {
				error: `File too large (${formatBytes(stats.size)} > ${formatBytes(maxSize)})`,
			}
		}

		const isText = isTextFile(filePath)
		const content = readFileSync(filePath, isText ? 'utf-8' : 'base64')

		return {content, isBinary: !isText, size: stats.size}
	} catch (error) {
		if (error instanceof Error) {
			if ('code' in error && error.code === 'ENOENT') {
				return {error: 'File not found'}
			}
			if ('code' in error && error.code === 'EACCES') {
				return {error: 'Permission denied'}
			}
			return {error: error.message}
		}
		return {error: String(error)}
	}
}

export function parseFileReferences(text: string): string[] {
	const refs: string[] = []
	let match
	while ((match = FILE_REF_RE.exec(text)) !== null) {
		if (match[1]) {
			refs.push(match[1])
		}
	}
	return refs
}

export function resolveFileReference(
	ref: string,
	maxSize: number,
): FileReference {
	const resolvedPath = resolvePath(ref)
	const result = readFileContent(resolvedPath, maxSize)

	if ('error' in result) {
		return {
			original: ref,
			resolvedPath,
			content: '',
			size: 0,
			isBinary: false,
			error: result.error,
		}
	}

	return {
		original: ref,
		resolvedPath,
		content: result.content,
		size: result.size,
		isBinary: result.isBinary,
	}
}

export function expandFileReferences(
	text: string,
	maxSize: number,
): {expandedText: string; warnings: string[]} {
	const refs = parseFileReferences(text)
	if (refs.length === 0) {
		return {expandedText: text, warnings: []}
	}

	const warnings: string[] = []
	const fileMap = new Map<string, FileReference>()
	let totalSize = 0

	for (const ref of refs) {
		const fileRef = resolveFileReference(ref, maxSize)
		fileMap.set(ref, fileRef)

		if (fileRef.error) {
			warnings.push(`Failed to load @${ref}: ${fileRef.error}`)
		} else {
			totalSize += fileRef.size
		}
	}

	if (totalSize > 0) {
		warnings.push(
			`Loaded ${refs.length} file(s) (${formatBytes(totalSize)} total)`,
		)
	}

	let expandedText = text
	for (const [ref, fileRef] of fileMap.entries()) {
		if (fileRef.error) {
			expandedText = expandedText.replace(
				`@${ref}`,
				`[⚠️ Failed to load @${ref}: ${fileRef.error}]`,
			)
			continue
		}

		const marker = `--- @${ref}${fileRef.isBinary ? ' (binary, base64)' : ''} ---`
		const endMarker = '--- end ---'
		const replacement = `${marker}\n${fileRef.content}\n${endMarker}`
		expandedText = expandedText.replace(`@${ref}`, replacement)
	}

	return {expandedText, warnings}
}
