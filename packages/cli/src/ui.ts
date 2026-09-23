#!/usr/bin/env bun
/**
 * Serve the built WebUI and open the browser.
 * Usage: buddy-agent ui [--port 5173] [--dev]
 */
import {spawn} from 'child_process'
import {existsSync} from 'fs'
import {dirname, join} from 'path'
import {fileURLToPath} from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const webuiRoot = join(__dirname, '..', '..', 'webui')
const distDir = join(webuiRoot, 'dist')

function parseArgs(argv: string[]): {port: number; dev: boolean} {
	let port = 5173
	let dev = false
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (a === '--dev') dev = true
		if (a === '--port' && argv[i + 1]) {
			port = Number(argv[++i]) || 5173
		}
	}
	return {port, dev}
}

function openBrowser(url: string): void {
	const platform = process.platform
	const cmd =
		platform === 'win32' ? 'cmd' : platform === 'darwin' ? 'open' : 'xdg-open'
	const args = platform === 'win32' ? ['/c', 'start', '', url] : [url]
	spawn(cmd, args, {detached: true, stdio: 'ignore'}).unref()
}

export async function runUiCommand(argv: string[]): Promise<void> {
	const {port, dev} = parseArgs(argv)

	if (!existsSync(webuiRoot)) {
		console.error('WebUI package not found at', webuiRoot)
		process.exit(1)
	}

	if (dev) {
		console.error(`Starting WebUI dev server on http://127.0.0.1:${port}`)
		const child = spawn(
			'bun',
			['run', 'dev', '--', '--port', String(port), '--host'],
			{
				cwd: webuiRoot,
				stdio: 'inherit',
				shell: true,
			},
		)
		setTimeout(() => openBrowser(`http://127.0.0.1:${port}`), 1500)
		await new Promise<void>((resolve, reject) => {
			child.on('exit', code => {
				if (code === 0) resolve()
				else reject(new Error(`WebUI exited with code ${code}`))
			})
		})
		return
	}

	if (!existsSync(join(distDir, 'index.html'))) {
		console.error('Building WebUI…')
		const build = spawn('bun', ['run', 'build'], {
			cwd: webuiRoot,
			stdio: 'inherit',
			shell: true,
		})
		await new Promise<void>((resolve, reject) => {
			build.on('exit', code => {
				if (code === 0) resolve()
				else reject(new Error(`WebUI build failed with code ${code}`))
			})
		})
	}

	console.error(`Serving WebUI from dist on http://127.0.0.1:${port}`)
	const preview = spawn(
		'bun',
		['run', 'preview', '--', '--port', String(port), '--host'],
		{
			cwd: webuiRoot,
			stdio: 'inherit',
			shell: true,
		},
	)
	setTimeout(() => openBrowser(`http://127.0.0.1:${port}`), 1200)
	await new Promise<void>((resolve, reject) => {
		preview.on('exit', code => {
			if (code === 0) resolve()
			else reject(new Error(`WebUI preview exited with code ${code}`))
		})
	})
}
