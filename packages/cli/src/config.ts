import {existsSync, readFileSync} from 'fs'
import {homedir} from 'os'
import {join} from 'path'

export interface CliConfig {
	workerUrl: string
	secret: string
	userId: string
	commandDirectories: readonly string[]
	maxFileSize: number
}

function parseDotEnv(content: string): Record<string, string> {
	const result: Record<string, string> = {}
	for (const line of content.split('\n')) {
		const trimmed = line.trim()
		if (!trimmed || trimmed.startsWith('#')) continue
		const eqIdx = trimmed.indexOf('=')
		if (eqIdx === -1) continue
		const key = trimmed.slice(0, eqIdx).trim()
		let value = trimmed.slice(eqIdx + 1).trim()
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1)
		}
		result[key] = value
	}
	return result
}

function loadDotEnv(): void {
	const candidates = [
		join(homedir(), '.buddy-agent', '.env'),
		join(process.cwd(), '.env'),
	]
	for (const envPath of candidates) {
		if (!existsSync(envPath)) continue
		const vars = parseDotEnv(readFileSync(envPath, 'utf-8'))
		for (const [key, value] of Object.entries(vars)) {
			process.env[key] ??= value
		}
	}
}

export function loadConfig(argv: string[]): CliConfig {
	loadDotEnv()
	const args = parseArgs(argv)

	const workerUrl =
		args.url ??
		process.env.BUDDY_AGENT_URL ??
		'https://buddy-agent.involvex.workers.dev'
	const secret = args.secret ?? process.env.CLI_SECRET ?? ''
	const userId = args.user ?? process.env.BUDDY_CLI_USER ?? 'local'
	const commandsDir =
		args['commands-dir'] ??
		process.env.BUDDY_COMMANDS_DIR ??
		join(homedir(), '.buddy-agent', 'commands')
	const maxFileSizeArg = Number(args['max-file-size'])
	const maxFileSizeEnv = Number(process.env.BUDDY_MAX_FILE_SIZE)
	const maxFileSize =
		!isNaN(maxFileSizeArg) && maxFileSizeArg > 0
			? maxFileSizeArg
			: !isNaN(maxFileSizeEnv) && maxFileSizeEnv > 0
				? maxFileSizeEnv
				: 1_048_576

	if (!secret) {
		console.error(
			'Error: CLI_SECRET is required. Provide it via:\n' +
				'  1. ~/.buddy-agent/.env  (CLI_SECRET=your-secret)\n' +
				'  2. .env in the current directory\n' +
				'  3. export CLI_SECRET=your-secret\n' +
				'  4. buddy-agent --secret your-secret',
		)
		process.exit(1)
	}

	return {
		workerUrl,
		secret,
		userId,
		commandDirectories: [commandsDir],
		maxFileSize,
	}
}

function parseArgs(argv: string[]): Record<string, string> {
	const result: Record<string, string> = {}
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i]
		if (arg?.startsWith('--')) {
			const key = arg.slice(2)
			const next = argv[i + 1]
			if (next && !next.startsWith('--')) {
				result[key] = next
				i++
			}
		}
	}
	return result
}
