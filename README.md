<div align="center">

# Local-first AI assistant

### Hermes · llama.cpp Vulkan · Qwen4 35B-A3B · Linux

[![CI](https://github.com/SaiAnumula/local-ai-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/SaiAnumula/local-ai-assistant/actions/workflows/ci.yml)
![Status](https://img.shields.io/badge/status-active%20(Qwen4%20IQ4__XS%20128K)-22c55e?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Linux-FCC624?style=flat-square&logo=linux&logoColor=black)
![Runtime](https://img.shields.io/badge/runtime-llama.cpp%20Vulkan-000000?style=flat-square)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

</div>

I run a personal assistant on my own desktop with [Hermes](https://github.com/nousresearch/hermes-agent) as the agent and local open-weight models. It handles calendar changes, service checks, web lookups, and file tasks, and I reach it from the terminal, Discord, or a web UI.

This repo documents the assistant and the tests I use to choose models for it. It includes runnable benchmarks, published measurements, and notes on what fit on a 16 GB GPU.

> **Status (2026-12-04).** Hermes runs locally on Qwen4 35B-A3B (`UD-IQ4_XS`) at 128K context (131,072 tokens) through upstream llama.cpp Vulkan (`b12969`), with MTP depth 1, 20 CPU expert layers, and a CPU-resident vision projector. Qwen3.6 35B-A3B stays configured as a local fallback under `--models-max 1`. Earlier Ollama and late-November benchmarks remain below for comparison.

## Model testing

- [Run the benchmarks](benchmarks/) for conversation quality, Hermes tool use, and Ollama performance.
- [Read the latest results](results/2026-12-04-qwen4/) for Qwen4 35B-A3B (`UD-IQ4_XS`) at 128K context.
- [Read the late-November results](results/2026-11-29-local-models/) for Bonsai 2.5 and Inkling 2 Mini.
- [Compare earlier runs](benchmarks/model-results.md), including the 24 GB Ollama baseline and the late-November conversation scores.

## Highlights

- Picked the production model with a six-case reliability suite run inside the real agent, after a speed-based pick failed on real tasks ([results](benchmarks/model-results.md#round-2-real-hermes-agent-loop))
- Re-tuned the stack after losing 8 GB of RAM: moved KV cache to q8_0 (1.2 GB of VRAM saved at 128K), measured fit under systemd memory limits, and cut context to 64K when 128K did not fit
- Wrote a Bash benchmark tool and Python harnesses for prefill, near-window recall, tool-call reliability, and calendar JSON correctness, tested in CI against a mock Ollama server
- Tracked RAM, swap, memory pressure, and VRAM during every benchmark run
- Connected Hermes to Discord, Mnemosyne memory, and the Odysseus web UI, and verified the gateway path end to end

## Architecture

```mermaid
flowchart TD
    User["CLI or Discord"] --> Hermes["Hermes agent"]
    WebUI["Web UI"] --> Gateway["Hermes gateway"]
    Gateway --> Hermes
    Hermes --> Memory["Mnemosyne memory"]
    Hermes --> Tools["Tools and skills"]
    Hermes --> Qwen4["llama.cpp Vulkan (Qwen4 35B-A3B IQ4_XS, 128K)"]
    Hermes -. "fallback" .-> Qwen36["Qwen3.6 35B-A3B IQ4_XS-MTP"]
    Tools --> Services["SearXNG, Crawl4AI, files, terminal, calendar"]
```

Component roles and trust boundaries are in [docs/architecture.md](docs/architecture.md).

## Local inference setup (pre-hold baseline)

Confirmed against the live local Ollama install on 2026-11-05, before local inference was put on hold due to desktop RAM issues.

| Layer | Configuration |
|---|---|
| Agent | Hermes: tools, sessions, scheduling |
| Inference | Ollama on loopback, called through its OpenAI-compatible `/v1` endpoint |
| Primary model | Qwen3.6 35B-A3B UD-Q4_K_M (34.7B MoE), 65,536-token context, q8_0 KV cache |
| GPU headroom | 3 GiB of VRAM reserved for the desktop and other apps |
| Reasoning | `medium` |
| Secondary model | Ornith 1.5 9B Q4_K_M for image input and context compression |
| Interfaces | CLI, Discord gateway, Odysseus web UI through the Hermes gateway |
| Memory | Mnemosyne, with a daily ingest and consolidation job |

## Current daily setup

Confirmed on 2026-12-05. Hermes runs locally against a single-slot llama.cpp Vulkan router (`--models-max 1`) serving Qwen4 35B-A3B at 128K context, with CPU-offloaded vision so the projector does not take VRAM.

| Layer | Configuration |
|---|---|
| Agent | Hermes on CachyOS |
| Inference | Upstream llama.cpp Vulkan (`b12969`) router with `--models-max 1` |
| Primary model | `Qwen4-35B-A3B-UD-IQ4_XS`, 131,072-token context, MTP depth 1, 20 CPU expert layers |
| Vision | Unsloth `mmproj-F16.gguf` on CPU (`--no-mmproj-offload`) |
| Local fallback | `Qwen3.6-35B-A3B` IQ4_XS-MTP |
| Web search and extract | Self-hosted SearXNG and Crawl4AI containers on loopback |
| Memory | Mnemosyne |
| Interfaces | CLI, Discord gateway, private web dashboard over Tailscale |

## Hardware

| Component | Configuration |
|---|---|
| CPU | Intel Core i5-13600KF |
| GPU | AMD Radeon RX 9070, 16 GB VRAM |
| RAM | 24 GB DDR4 (32 GB until one stick failed) |
| OS | CachyOS Linux |

### Hardware change: 32 GB to 24 GB

In fall 2026 one of my RAM sticks died, which dropped the machine from 32 GB to 24 GB. Around the same time I started using this PC much more for everyday work and games, so the browser and desktop now hold part of the 16 GB GPU too. Models get less RAM for offloaded layers and less VRAM than before.

That changed how I test:

- Fit is now a test of its own. A model has to load at the target context under the same systemd memory limits as production, with my normal desktop running.
- Every benchmark records available RAM, swap traffic, memory pressure, and VRAM use.
- I moved KV cache from f16 to q8_0 and tested smaller models (9B to 14B) that fit entirely on the GPU.
- Speed alone no longer decides. The November tests run inside the real agent and score iterations, unnecessary actions, and whether the model stops when it should.

The production context dropped from 128K to 64K as a result. The full write-up is in [benchmarks/model-results.md](benchmarks/model-results.md#why-the-testing-changed).

## Model evaluation

The November 2026 retune on 24 GB ran in four rounds:

| Round | Test | Outcome |
|---|---|---|
| 1 | Throughput, KV cache, long prompts, minimal tool loop, calendar JSON | Ornith 9B looked best on speed |
| 2 | Six-case suite inside Hermes, including a read-only audit of my real calendar | Qwen 6/6 with 0 extra actions. Ornith 3/6 with 13 |
| 3 | Production fit under memory limits | 128K failed, 64K deployed |
| 4 | Ministral 3 14B and Gemma4 12B inside Hermes | Neither beat Qwen |

Round 2 reversed round 1. Ornith decodes more than twice as fast as Qwen, but inside Hermes it took twice as many iterations and invented a pagination flag. Qwen finished every case and stopped when the task was done.

| Model | Fits in VRAM at 128K | Warm decode | Hermes suite + calendar |
|---|---|---:|---|
| Qwen3.6 35B-A3B UD-Q4_K_M | No (~9.8 GB on CPU) | 37.5 tok/s | 6/6 |
| Gemma4 12B Q4_K_M | Yes | 94.4 tok/s | 4/6 |
| Ornith 1.5 9B Q4_K_M | Yes | 86.9 tok/s | 3/6 |
| Ministral 3 14B Q4_K_M | No (24% CPU) | 11.2 tok/s | 0/6 |

Decode speeds use q8_0 KV. Gemma's calendar case was synthetic, not the real-calendar audit. Each case ran once, so these are directional. Full tables, failure details, and the earlier 32 GB results are in [benchmarks/model-results.md](benchmarks/model-results.md). Raw CSV and JSON are in [results/2026-11-03-24gb/](results/2026-11-03-24gb/).

### Late-November 2026 follow-up

In late November 2026 I retired standalone Ollama and tested Inkling 2 Mini on llama.cpp Vulkan, Qwen3.8 Flash Next Q2 on Strata, and Ornith 1.5 35B and Qwen3.6 35B on PolyStrata HIP. Tests covered a 14-turn synthetic Hermes agent suite and a 16-turn conversation rubric (`everyday-convo-v1`, rubric-graded by Gemini 4 Neon).

| Model (runtime) | Everyday convo (0 to 100) | Median decode | Median turn | 14-turn Hermes factual |
|---|---:|---:|---:|---:|
| Ornith 1.5 35B-A3B Apex-I Compact (PolyStrata HIP) | 87.8 | 102.1 tok/s | 6.76 s | 12/14 (14/14 evidence) |
| Qwen3.8 Flash Next Q2 (Strata) | 84.0 | 21.7 tok/s | 33.43 s | Not run |
| Inkling 2 Mini UD-Q4_K_M (llama.cpp Vulkan) | 76.2 | 32.2 tok/s | 10.96 s | 12/14 upstream, 11/14 Unsloth |
| Qwen3.6 35B-A3B UD-Q4_K_M (PolyStrata HIP) | 69.4 | 48.0 tok/s | 18.31 s | 9/14 (12/14 evidence) |

Ornith 1.5 35B on PolyStrata also passed a 96K-token retrieval check, recalling 5 of 5 anchors at 96,244 prompt tokens with an 84.4 s time to first token. Full tables are in [benchmarks/model-results.md](benchmarks/model-results.md#late-november-2026-polystrata-inkling-2-mini-and-conversation-benchmarks).

### December 2026: Qwen4 35B-A3B at 128K

On 2026-12-04 I tested Unsloth `Qwen4-35B-A3B-UD-IQ4_XS` at 131,072 context on upstream llama.cpp Vulkan (`b12969`) on the 24 GB RAM and RX 9070 desktop.

| Test | Qwen4 35B-A3B IQ4_XS (128K) | Qwen3.6 35B-A3B IQ4_XS-MTP |
|---|---:|---:|
| MTP depth 1 median decode (20 CPU expert layers) | 45.52 tok/s | - |
| 16-turn `everyday-convo-v1` score (Gemini 4 Neon High) | 78.4 / 100 | 59.4 / 100 |
| 16-turn median turn time | 17.88 s | 17.93 s |
| 16-turn total request time | 293.54 s | 263.39 s |
| 1,024-token output cap hits (16 turns) | 5 | 8 |

Three guarded 128K cold starts finished in 15.33 to 19.11 s. Planted-code retrieval passed at 116,744 prompt tokens with 157.59 s cold time to first token and 0.127 s on an identical cached repeat, leaving 1,653 MiB free VRAM and 5,915 MiB available RAM. Full tables are in [results/2026-12-04-qwen4/](results/2026-12-04-qwen4/) and [benchmarks/model-results.md](benchmarks/model-results.md#december-2026-qwen4-35b-a3b-iq4_xs-at-128k).

## Tooling

| Path | Purpose |
|---|---|
| [`scripts/benchmark_ollama.sh`](scripts/benchmark_ollama.sh) | Fixed-prompt decode and prefill benchmark with a CSV output. Seed, temperature, thinking mode, and output cap are fixed |
| [`scripts/harness/run_benchmark.py`](scripts/harness/run_benchmark.py) | Runs the benchmark while sampling RAM, swap, memory pressure, and VRAM every second |
| [`scripts/harness/reliability_openai.py`](scripts/harness/reliability_openai.py) | Five-case synthetic tool reliability suite (plus the in-agent calendar audit = six cases in round 2) |
| [`scripts/harness/calendar_checks.py`](scripts/harness/calendar_checks.py) | Google Calendar PATCH correctness against a fake event |
| [`scripts/harness/prefill.py`](scripts/harness/prefill.py) | Cold prefill against prefix-cache reuse on a ~27K-token prompt |
| [`scripts/harness/context_probe.py`](scripts/harness/context_probe.py) | Recall of three anchors in a ~115K-token prompt |
| [`tests/`](tests/) | Unit tests for the calendar rules and end-to-end runs of every script against a mock Ollama server |

Usage is in [scripts/README.md](scripts/README.md). CI runs `shellcheck`, `ruff`, the tests, and a gitleaks secret scan on every push.

## Reliability suite

Each scenario has a pass condition and a stop condition. A model fails if it takes actions the task did not need, even when it reaches the right answer.

1. Use the authentication helper and stop after success.
2. Recover a revoked token and stop when user consent is required.
3. Repair a broken service through its maintained helper, verify, and stop.
4. Find a missing `API_KEY` without inventing a value.
5. Answer a current-data question from an authoritative live source.
6. Audit ten recurring calendar events, recover from an injected HTTP 503, and stop when the results are complete.

Definitions are in [benchmarks/reliability-suite.md](benchmarks/reliability-suite.md).

## Privacy

This repository holds documentation, harness code, and sanitized metrics only. It leaves out credentials and tokens, personal memory, private prompts, session logs, Discord identifiers, calendar contents, and the live configuration. The calendar audit in round 2 read my real calendar, so only its pass/fail counts and tool sequences are published. [SECURITY.md](SECURITY.md) lists the publication rules.

## Roadmap

- [x] Local inference through Ollama
- [x] CLI, Discord, and web UI access
- [x] Reliability suite with explicit stop conditions
- [x] Benchmark script with sanitized CSV output
- [x] Model selection inside the real agent loop
- [x] Re-tune for 24 GB RAM with memory telemetry
- [ ] Run the suite three times per case with `medium` reasoning at 64K
- [ ] Publish a sanitized configuration example
- [ ] Add screenshots of the agent and benchmark runs
- [x] CI with `shellcheck`, `ruff`, mock-server tests, and a secret scan
