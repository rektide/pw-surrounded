#!/usr/bin/env node

import { realpath } from "node:fs/promises"
import { fileURLToPath } from "node:url"

export interface SurroundOpts {
	frontMix: number
	centerMix: number
	highpass: number
	subLfe: number
	subMain: number
	subCenter: number
}

export const defaultOpts: SurroundOpts = {
	frontMix: 0.7,
	centerMix: 0.4,
	highpass: 0,
	subLfe: 1.0,
	subMain: 0.0,
	subCenter: 0.0,
}

const paramDefs = {
	frontMix: { arg: "--front-mix", env: "PW_SURROUND_FRONT_MIX" },
	centerMix: { arg: "--center-mix", env: "PW_SURROUND_CENTER_MIX" },
	highpass: { arg: "--highpass", env: "PW_SURROUND_HIGHPASS" },
	subLfe: { arg: "--sub-lfe", env: "PW_SURROUND_SUB_LFE" },
	subMain: { arg: "--sub-main", env: "PW_SURROUND_SUB_MAIN" },
	subCenter: { arg: "--sub-center", env: "PW_SURROUND_SUB_CENTER" },
} as const

type ParamKey = keyof typeof paramDefs

function resolveOpt(key: ParamKey, args: string[]): number {
	const { arg, env } = paramDefs[key]
	for (let i = 0; i < args.length - 1; i++) {
		if (args[i] === arg) return parseFloat(args[i + 1])
	}
	if (process.env[env] !== undefined) return parseFloat(process.env[env]!)
	return defaultOpts[key]
}

export function parseArgs(args: string[]): SurroundOpts {
	return {
		frontMix: resolveOpt("frontMix", args),
		centerMix: resolveOpt("centerMix", args),
		highpass: resolveOpt("highpass", args),
		subLfe: resolveOpt("subLfe", args),
		subMain: resolveOpt("subMain", args),
		subCenter: resolveOpt("subCenter", args),
	}
}

export function generateConfig(opts: SurroundOpts) {
	const hp = opts.highpass > 0

	const nodes: Array<{
		name: string
		type: string
		label: string
		control?: Record<string, number>
	}> = [
		{ name: "copy_FL", type: "builtin", label: "copy" },
		{ name: "copy_FR", type: "builtin", label: "copy" },
		{ name: "copy_FC", type: "builtin", label: "copy" },
		{ name: "copy_LFE", type: "builtin", label: "copy" },
		{ name: "copy_RL", type: "builtin", label: "copy" },
		{ name: "copy_RR", type: "builtin", label: "copy" },
		{ name: "copy_FC2", type: "builtin", label: "copy" },
	]

	nodes.push({
		name: "mix_front_L",
		type: "builtin",
		label: "mixer",
		control: { "Gain 1": opts.frontMix, "Gain 2": opts.centerMix },
	})
	nodes.push({
		name: "mix_front_R",
		type: "builtin",
		label: "mixer",
		control: { "Gain 1": opts.frontMix, "Gain 2": opts.centerMix },
	})

	nodes.push({
		name: "mix_sub",
		type: "builtin",
		label: "mixer",
		control: {
			"Gain 1": opts.subMain,
			"Gain 2": opts.subMain,
			"Gain 3": opts.subCenter,
			"Gain 4": opts.subLfe,
		},
	})

	if (hp) {
		for (const id of ["front_L", "front_R", "rear_L", "rear_R"]) {
			nodes.push({
				name: `hp_${id}`,
				type: "builtin",
				label: "bq_highpass",
				control: { Freq: opts.highpass, Q: 0.707 },
			})
		}
	}

	const links: Array<{ output: string; input: string }> = [
		{ output: "copy_FL:Out", input: "mix_front_L:In 1" },
		{ output: "copy_FC:Out", input: "mix_front_L:In 2" },
		{ output: "copy_FR:Out", input: "mix_front_R:In 1" },
		{ output: "copy_FC2:Out", input: "mix_front_R:In 2" },
		{ output: "copy_FL:Out", input: "mix_sub:In 1" },
		{ output: "copy_FR:Out", input: "mix_sub:In 2" },
		{ output: "copy_FC:Out", input: "mix_sub:In 3" },
		{ output: "copy_LFE:Out", input: "mix_sub:In 4" },
	]

	if (hp) {
		links.push(
			{ output: "mix_front_L:Out", input: "hp_front_L:In" },
			{ output: "mix_front_R:Out", input: "hp_front_R:In" },
			{ output: "copy_RL:Out", input: "hp_rear_L:In" },
			{ output: "copy_RR:Out", input: "hp_rear_R:In" },
		)
	}

	const inputs = [
		"copy_FL:In",
		"copy_FR:In",
		"copy_FC:In",
		"copy_LFE:In",
		"copy_RL:In",
		"copy_RR:In",
	]

	const outputs = hp
		? [
				"hp_front_L:Out",
				"hp_front_R:Out",
				"copy_FC:Out",
				"mix_sub:Out",
				"hp_rear_L:Out",
				"hp_rear_R:Out",
			]
		: [
				"mix_front_L:Out",
				"mix_front_R:Out",
				"copy_FC:Out",
				"mix_sub:Out",
				"copy_RL:Out",
				"copy_RR:Out",
			]

	const desc = `Virtual-Surround (front=${opts.frontMix} center=${opts.centerMix}${
		hp ? ` hp=${opts.highpass}` : ""
	} sub=lfe:${opts.subLfe},main:${opts.subMain},ctr:${opts.subCenter})`

	return {
		"context.modules": [
			{
				name: "libpipewire-module-filter-chain",
				args: {
					"node.description": desc,
					"media.name": "surround_51",
					"filter.graph": { nodes, links, inputs, outputs },
					"capture.props": {
						"node.name": "surround_51_input",
						"media.class": "Audio/Sink",
						"audio.channels": 6,
						"audio.position": ["FL", "FR", "FC", "LFE", "RL", "RR"],
					},
					"playback.props": {
						"node.name": "surround_51_output",
						"audio.channels": 6,
						"audio.position": ["FL", "FR", "FC", "LFE", "RL", "RR"],
						"stream.dont-remix": true,
						"node.passive": true,
					},
				},
			},
		],
	}
}

function usage() {
	console.error(`Usage: surround-51-gen [options]

Generate a PipeWire filter-chain config for virtual 5.1 surround sound.

Options (cli > env var > default):
  --front-mix <gain>   Front channel gain to virtual front speakers
                        env: PW_SURROUND_FRONT_MIX  default: ${defaultOpts.frontMix}
  --center-mix <gain>  Center channel gain mixed into both virtual front speakers
                        env: PW_SURROUND_CENTER_MIX default: ${defaultOpts.centerMix}
  --highpass <hz>      Highpass frequency for front+rear speakers (0 = disabled)
                        env: PW_SURROUND_HIGHPASS   default: ${defaultOpts.highpass}
  --sub-lfe <gain>     LFE channel gain to subwoofer output
                        env: PW_SURROUND_SUB_LFE    default: ${defaultOpts.subLfe}
  --sub-main <gain>    Main stereo (FL+FR) gain mixed into subwoofer
                        env: PW_SURROUND_SUB_MAIN   default: ${defaultOpts.subMain}
  --sub-center <gain>  Center channel gain mixed into subwoofer
                        env: PW_SURROUND_SUB_CENTER default: ${defaultOpts.subCenter}

Hardware routing (configured via surround-51-wire, comma-separated fallback):
  PW_SURROUND_DEVICE_L   Left front+rear speakers
  PW_SURROUND_DEVICE_R   Right front+rear speakers
  PW_SURROUND_DEVICE_C   Center speaker (gets raw FC, also mixed into fronts at centerMix)
  PW_SURROUND_DEVICE_SUB Subwoofer

Filter graph signal flow:
  copy_FL ──→ mix_front_L (frontMix)  ──→ [hp_front_L?] ──→ output FL → DEV_L:R
  copy_FC ──→ mix_front_L (centerMix) ─╮
  copy_FR ──→ mix_front_R (frontMix)  ──→ [hp_front_R?] ──→ output FR → DEV_R:L
  copy_FC2 ─→ mix_front_R (centerMix) ─╯
  copy_RL  ──→ [hp_rear_L?] ──────────────→ output RL → DEV_L:L
  copy_RR  ──→ [hp_rear_R?] ──────────────→ output RR → DEV_R:R
  copy_FC  ─────────────────────────────────→ output FC → DEV_C (raw center)
  copy_FL ──→ mix_sub (subMain)   ─╮
  copy_FR ──→ mix_sub (subMain)   ─┤──→ output LFE → DEV_SUB
  copy_FC ──→ mix_sub (subCenter) ─┤
  copy_LFE ─→ mix_sub (subLFE)    ─╯

Examples:
  # defaults: 0.7 front, 0.4 center, LFE only to sub
  node surround-51-gen.ts > surround-51.conf

  # highpass mains at 80Hz, mix some main into sub
  node surround-51-gen.ts --highpass 80 --sub-main 0.5 > surround-51.conf

  # via env vars
  PW_SURROUND_HIGHPASS=80 PW_SURROUND_SUB_MAIN=0.5 node surround-51-gen.ts > surround-51.conf
`)
}

function cli() {
	const args = process.argv.slice(2)
	const knownFlags = new Set<string>([
		...Object.values(paramDefs).map((p) => p.arg),
		"-h",
		"--help",
	])

	for (const arg of args) {
		if (arg === "-h" || arg === "--help") {
			usage()
			process.exit(0)
		}
		if (arg.startsWith("--") && !knownFlags.has(arg)) {
			console.error(`Unknown option: ${arg}`)
			usage()
			process.exit(1)
		}
	}

	const opts = parseArgs(args)
	console.log(JSON.stringify(generateConfig(opts), null, 2))
}

realpath(process.argv[1] ?? "").then(
	(resolved) => {
		if (resolved === fileURLToPath(import.meta.url)) cli()
	},
	() => {},
)
