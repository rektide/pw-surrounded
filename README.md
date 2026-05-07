# pw-surrounded

PipeWire virtual 5.1 surround sound via filter-chain — standalone scripts.

Creates a 6-channel virtual sink (FL FR FC LFE RL RR) with configurable
channel mixing and optional highpass. Three scripts handle the lifecycle:

- **surround-51-gen.ts** — Generate filter-chain JSON config (parameterized)
- **surround-51-activate.ts** — Generate + install + restart + wire
- **surround-51-wire.ts** — Route virtual sink ports to physical hardware via pw-link

## Hardware layout

| Device | L channel | R channel |
|---|---|---|
| BS5P-ARC (or Mpow HC5 fallback) | rear-left | front-left |
| FiiO E10 (WEILIANG) | front-right | rear-right |
| Dell AC511 Sound Bar | center | center |
| SB X-Fi Surround 5.1 | subwoofer | subwoofer |

## Usage

```sh
# Generate config with defaults
node surround-51-gen.ts > surround-51.conf

# Generate, install, restart pipewire, and wire ports
node surround-51-activate.ts --install

# Disable surround and restart pipewire
node surround-51-activate.ts --off

# Highpass mains at 80Hz, mix some main into sub
node surround-51-activate.ts --highpass 80 --sub-main 0.5 --install
```

## Configuration

All mixing parameters can be set via CLI args, env vars, or use defaults:

| Parameter | CLI flag | Env var | Default |
|---|---|---|---|
| Front mix | `--front-mix` | `PW_SURROUND_FRONT_MIX` | 0.7 |
| Center mix | `--center-mix` | `PW_SURROUND_CENTER_MIX` | 0.4 |
| Highpass | `--highpass` | `PW_SURROUND_HIGHPASS` | 0 |
| Sub LFE | `--sub-lfe` | `PW_SURROUND_SUB_LFE` | 1.0 |
| Sub main | `--sub-main` | `PW_SURROUND_SUB_MAIN` | 0.0 |
| Sub center | `--sub-center` | `PW_SURROUND_SUB_CENTER` | 0.0 |

Priority: CLI arg > env var > default.

Device routing via env vars (`PW_SURROUND_DEVICE_L`, `_R`, `_C`, `_SUB`) —
comma-separated lists for fallback, first available wins.

## Filter graph signal flow

```
copy_FL → mix_front_L (frontMix) → [hp_front_L?] → output FL → DEV_L:R
copy_FC → mix_front_L (centerMix) ─╮
copy_FR → mix_front_R (frontMix) → [hp_front_R?] → output FR → DEV_R:L
copy_FC2→ mix_front_R (centerMix) ─╯
copy_RL → [hp_rear_L?] → output RL → DEV_L:L
copy_RR → [hp_rear_R?] → output RR → DEV_R:R
copy_FC → output FC → DEV_C (raw center)
copy_FL → mix_sub (subMain) ─╮
copy_FR → mix_sub (subMain) ─┤→ output LFE → DEV_SUB
copy_FC → mix_sub (subCenter)┤
copy_LFE→ mix_sub (subLFE)  ─╯
```
