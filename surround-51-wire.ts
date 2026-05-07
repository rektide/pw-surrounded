#!/usr/bin/env node

import { exec } from "node:child_process/promises"
import { realpath } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const deviceDefaults = {
	L: "alsa_output.usb-Generic_BS5P-ARC_20170726905955-00.analog-stereo,alsa_output.usb-QTIL_LP-UNF_ABCDEF0123456789-00.analog-stereo",
	R: "alsa_output.usb-WEIL_WEILIANG_24BIT_USB-01.analog-stereo",
	C: "alsa_output.usb-Dell_Dell_AC511_USB_SoundBar-00.analog-stereo",
	SUB: "alsa_output.usb-Creative_Technology_Ltd_SB_X-Fi_Surround_5.1_Pro_00000658-00.analog-stereo",
}

const sleep = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms))

function getCandidates(key: keyof typeof deviceDefaults): string {
	return process.env[`PW_SURROUND_DEVICE_${key}`] ?? deviceDefaults[key]
}

function resolveDevice(
	candidates: string,
	ports: string,
): string | null {
	for (const dev of candidates.split(",")) {
		const trimmed = dev.trim()
		if (!trimmed) continue
		if (ports.includes(`${trimmed}:playback_FL`)) return trimmed
	}
	return null
}

export async function wirePorts(): Promise<string> {
	let outputPorts = ""
	for (let i = 0; i < 30; i++) {
		try {
			;({ stdout: outputPorts } = await exec("pw-link -o"))
			if (outputPorts.includes("surround_51_output:")) break
		} catch {}
		await sleep(500)
	}

	if (!outputPorts.includes("surround_51_output:")) {
		throw new Error("surround_51_output node not found after waiting")
	}

	let inputPorts: string
	try {
		;({ stdout: inputPorts } = await exec("pw-link -i"))
	} catch {
		throw new Error("pw-link -i failed")
	}

	const devL = resolveDevice(getCandidates("L"), inputPorts)
	const devR = resolveDevice(getCandidates("R"), inputPorts)
	const devC = resolveDevice(getCandidates("C"), inputPorts)
	const devSub = resolveDevice(getCandidates("SUB"), inputPorts)

	if (!devL)
		console.error(
			`Warning: no left device found from: ${getCandidates("L")}`,
		)
	if (!devR)
		console.error(
			`Warning: no right device found from: ${getCandidates("R")}`,
		)
	if (!devC)
		console.error(
			`Info: no center device found (center will only be mixed into fronts)`,
		)
	if (!devSub)
		console.error(
			`Warning: no sub device found from: ${getCandidates("SUB")}`,
		)

	const src = "surround_51_output"
	const channels = ["FL", "FR", "FC", "LFE", "RL", "RR"] as const

	for (const dev of [devL, devR, devC, devSub]) {
		if (!dev) continue
		for (const ch of channels) {
			for (const playback of ["playback_FL", "playback_FR"]) {
				try {
					await exec(`pw-link -d ${src}:output_${ch} ${dev}:${playback}`)
				} catch {}
			}
		}
	}

	const wired: string[] = []

	if (devL) {
		await exec(`pw-link ${src}:output_FL ${devL}:playback_FR`)
		await exec(`pw-link ${src}:output_RL ${devL}:playback_FL`)
		wired.push(`  FL+center -> ${devL}:R (front left speaker)`)
		wired.push(`  RL        -> ${devL}:L (rear left speaker)`)
	}

	if (devR) {
		await exec(`pw-link ${src}:output_FR ${devR}:playback_FL`)
		await exec(`pw-link ${src}:output_RR ${devR}:playback_FR`)
		wired.push(`  FR+center -> ${devR}:L (front right speaker)`)
		wired.push(`  RR        -> ${devR}:R (rear right speaker)`)
	}

	if (devC) {
		await exec(`pw-link ${src}:output_FC ${devC}:playback_FL`)
		await exec(`pw-link ${src}:output_FC ${devC}:playback_FR`)
		wired.push(`  center    -> ${devC}   (center speaker)`)
	}

	if (devSub) {
		await exec(`pw-link ${src}:output_LFE ${devSub}:playback_FL`)
		await exec(`pw-link ${src}:output_LFE ${devSub}:playback_FR`)
		wired.push(`  sub mix   -> ${devSub}   (subwoofer)`)
	}

	return `Surround 5.1 wiring complete.\n${wired.join("\n")}\n`
}

async function main() {
	const result = await wirePorts()
	process.stdout.write(result)
}

realpath(process.argv[1] ?? "").then(
	(resolved) => {
		if (resolved === fileURLToPath(import.meta.url)) main()
	},
	() => {},
)
