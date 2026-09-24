import {spawnSync} from 'node:child_process'
import {join} from 'node:path'

const mobileDir = join(import.meta.dir, '../packages/mobile')

function run(cmd: string, args: string[]): number {
	const result = spawnSync(cmd, args, {
		cwd: mobileDir,
		stdio: 'inherit',
		shell: true,
		env: process.env,
	})
	return result.status ?? 1
}

const installStatus = run('bunx', ['expo', 'install', '--check'])
if (installStatus !== 0) {
	process.exit(installStatus)
}

const doctorStatus = run('npx', ['expo-doctor'])
process.exit(doctorStatus)
