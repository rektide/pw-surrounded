#!/usr/bin/env node

import { exec } from "node:child_process/promises"
import { mkdir, realpath, unlink, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { generateConfig, parseArgs } from "./surround-51-gen.ts"
import { wirePorts } from "./surround-51-wire.ts"

const confDir = `${process.env.XDG_CONFIG_HOME ?? `${process.env.HOME}/.config`}/pipewire/pipewire.conf.d`
const confPath = `${confDir}/surround-51.conf`

async function restartPipewire() {
	try {
		await exec(
			"systemctl --user restart pipewire pipewire-pulse wireplumber",
		)
	} catch {}
}

async function main() {
	const args = process.argv.slice(2)

	if (args.length === 0 || args[0] === "-h" || args[0] === "--help") {
		console.log(`Usage: surround-51-activate [GEN_OPTIONS...] [--install] [--off]

Generate and optionally install a surround 5.1 pipewire filter-chain config.
All generator options (--front-mix, --center-mix, etc.) pass through to surround-51-gen.

Additional flags:
  --install    Write config, restart pipewire, and wire ports
  --off        Remove config and restart pipewire

Generator help:
  node surround-51-gen.ts --help`)
		return
	}

	let install = false
	let off = false
	const genArgs: string[] = []
	const flagArgs = new Set([
		"--front-mix",
		"--center-mix",
		"--highpass",
		"--sub-lfe",
		"--sub-main",
		"--sub-center",
	])

	for (let i = 0; i < args.length; i++) {
		switch (args[i]) {
			case "--install":
				install = true
				break
			case "--off":
				off = true
				break
			default:
				if (flagArgs.has(args[i]) && i + 1 < args.length) {
					genArgs.push(args[i], args[i + 1])
					i++
				} else {
					genArgs.push(args[i])
				}
		}
	}

	if (off) {
		try {
			await unlink(confPath)
		} catch {}
		console.log("Surround 5.1 disabled. Restarting PipeWire...")
		await restartPipewire()
		return
	}

	const opts = parseArgs(genArgs)
	const config = generateConfig(opts)

	await mkdir(confDir, { recursive: true })
	console.log("Generating surround 5.1 config...")
	await writeFile(confPath, JSON.stringify(config, null, 2))

	if (install) {
		console.log("Restarting PipeWire...")
		await restartPipewire()
		console.log("Waiting for PipeWire to stabilize...")
		await new Promise<void>((resolve) => setTimeout(resolve, 2000))
		console.log("Wiring output ports to hardware...")
		const result = await wirePorts()
		process.stdout.write(result)
	} else {
		console.log(`Config written to ${confPath}`)
		console.log("Run with --install to restart pipewire and wire ports.")
	}
}

realpath(process.argv[1] ?? "").then(
	(resolved) => {
		if (resolved === fileURLToPath(import.meta.url)) main()
	},
	() => {},
)
