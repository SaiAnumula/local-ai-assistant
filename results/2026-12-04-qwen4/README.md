# Qwen4 35B-A3B (`UD-IQ4_XS`) at 128K context

Collected on 2026-12-04 and 2026-12-05 on the main desktop (Intel Core i5-13600KF, AMD Radeon RX 9070 16 GB, 24 GB DDR4, CachyOS).

## Runtime and weights

- Engine: upstream llama.cpp Vulkan `b12969` (`74e7f44650e264c311e777cd894e24f9847dc050`)
- Weights: `unsloth/Qwen4-35B-A3B-GGUF` (`UD-IQ4_XS`, revision `742bc191ff171a5678cc369d5d82436612426e23`)
- Context: 131,072 tokens
- Placement: explicit `--n-cpu-moe` with `--fit off` and `--override-tensor per_layer_token_embd=CPU`
- Vision: Unsloth `mmproj-F16.gguf` (899 MB) kept off VRAM with `--no-mmproj-offload`

## MTP depth screening at 128K

Three runs per configuration at 131,072 context with a 256-token output cap.

| Configuration | Median decode (tok/s) | Median request wall time (s) | Natural stops | Notes |
|---|---:|---:|---:|---|
| 20 CPU expert layers, MTP depth 0 | 37.29 | 11.02 | 3/3 | Lower decode rate |
| 20 CPU expert layers, MTP depth 1 | 45.52 | 13.41 | 3/3 | Selected for headroom and clean stops |
| 20 CPU expert layers, MTP depth 2 | 45.60 | - | 0/3 | Hit the 256-token cap on every run |
| 18 CPU expert layers, MTP depth 2 | 48.12 | - | - | Left 1,245 MiB free VRAM |

I picked 20 CPU expert layers with MTP depth 1 because it kept more VRAM free and stopped cleanly on every run.

## 128K cold start and long-context retrieval

- Cold start: three guarded 128K cold starts completed in 15.33 to 19.11 s.
- Fresh retrieval at 116,744 tokens: passed planted-code recall with 157.59 s cold time to first token.
- Cached repeat at 116,744 tokens: 0.127 s time to first token.
- Resource floor on the longest run: 1,653 MiB free VRAM, 5,915 MiB available RAM, 2.05% full memory PSI, zero OOM kills. Physical zram rose briefly by 1,653 MiB with no disk backing.

## 16-turn `everyday-convo-v1` comparison

Isolated serial runs comparing Qwen4 35B-A3B (`UD-IQ4_XS`, 128K, MTP depth 1) against the installed Qwen3.6 35B-A3B (`IQ4_XS-MTP`) launch configuration. Both models produced visible replies on all 16 turns with no tool schemas attached. Gemini 4 Neon High scored anonymized responses from 0 to 100.

| Metric | Qwen4 35B-A3B IQ4_XS | Qwen3.6 35B-A3B IQ4_XS-MTP |
|---|---:|---:|
| Overall score (0 to 100, single judge) | 78.4 | 59.4 |
| Median turn time | 17.88 s | 17.93 s |
| Total request time (16 turns) | 293.54 s | 263.39 s |
| Total generated tokens | 12,038 | 14,000 |
| Estimated reasoning tokens | 5,640 | 6,128 |
| 1,024-token cap hits | 5 | 8 |

## Vision check

On 2026-12-05 I attached `mmproj-F16.gguf` with `no-mmproj-offload = true` in the llama.cpp router preset and enabled `supports_vision` in Hermes. `/props` reported `modalities.vision: true` while keeping the projector on CPU. A Hermes CLI image test correctly identified a red square on the left and a blue circle on the right.
