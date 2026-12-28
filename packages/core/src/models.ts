import type { HardwareTier, Lang, ModelPreset } from "./types";

export const ASR_PRESETS: ModelPreset[] = [
  {
    id: "qwen3-asr-1.7b",
    name: "Qwen3-ASR-1.7B",
    kind: "asr",
    role: "default",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi", "auto"],
    runtime: "MLX on Apple Silicon, OpenAI-compatible local server, or sherpa-onnx on Windows/Linux",
    huggingFaceId: "Qwen/Qwen3-ASR-1.7B",
    mlxId: "mlx-community/Qwen3-ASR-1.7B-8bit",
    endpointHint: "http://127.0.0.1:8000/v1/audio/transcriptions",
    ramGbMin: 8,
    notes:
      "Recommended all-in-one 4-language default. Native streaming and offline ASR for Traditional Chinese (Taiwan/Minnan accents), English, Japanese, and Vietnamese.",
  },
  {
    id: "qwen3-asr-0.6b",
    name: "Qwen3-ASR-0.6B",
    kind: "asr",
    role: "lightweight",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi", "auto"],
    runtime: "MLX on Apple Silicon or OpenAI-compatible local server",
    huggingFaceId: "Qwen/Qwen3-ASR-0.6B",
    mlxId: "mlx-community/Qwen3-ASR-0.6B-8bit",
    endpointHint: "http://127.0.0.1:8001/v1/audio/transcriptions",
    ramGbMin: 4,
    notes: "Lightweight laptop tier (~811MB–1GB) with low time-to-first-token for everyday dictation.",
  },
  {
    id: "gipformer-65m",
    name: "Gipformer 65M RNNT",
    kind: "asr",
    role: "specialist",
    license: "Apache-2.0",
    languages: ["vi"],
    runtime: "sherpa-onnx / ONNX Runtime",
    huggingFaceId: "g-group-ai-lab/gipformer-65M-rnnt",
    endpointHint: "http://127.0.0.1:8010/v1/audio/transcriptions",
    ramGbMin: 2,
    notes: "Vietnamese specialist with strong North/Central/South accent coverage, including noisy workplace audio.",
  },
  {
    id: "phowhisper-large",
    name: "PhoWhisper-large",
    kind: "asr",
    role: "specialist",
    license: "Apache-2.0",
    languages: ["vi"],
    runtime: "faster-whisper / OpenAI-compatible local server",
    huggingFaceId: "vinai/PhoWhisper-large",
    endpointHint: "http://127.0.0.1:8011/v1/audio/transcriptions",
    ramGbMin: 8,
    notes: "1.55B Vietnamese Whisper fine-tune for high-accuracy offline Vietnamese dictation.",
  },
  {
    id: "fun-asr-nano-mlt",
    name: "Fun-ASR-Nano-Multilingual",
    kind: "asr",
    role: "specialist",
    license: "Apache-2.0",
    languages: ["ja", "zh-TW", "en", "vi"],
    runtime: "FunASR local server",
    huggingFaceId: "FunAudioLLM/Fun-ASR-MLT-Nano-2512",
    endpointHint: "http://127.0.0.1:8002/v1/audio/transcriptions",
    ramGbMin: 4,
    notes: "Japanese specialist (~850MB) with strong Japanese accuracy; also covers Chinese, English, and Vietnamese.",
  },
  {
    id: "whisper-large-v3-turbo",
    name: "whisper-large-v3-turbo",
    kind: "asr",
    role: "fallback",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi", "auto"],
    runtime: "whisper.cpp / faster-whisper",
    huggingFaceId: "openai/whisper-large-v3-turbo",
    endpointHint: "http://127.0.0.1:8178/v1/audio/transcriptions",
    ramGbMin: 6,
    notes: "Universal local fallback through whisper.cpp when a specialist or Qwen3-ASR server is unavailable.",
  },
];

export const LLM_PRESETS: ModelPreset[] = [
  {
    id: "qwen3-8b",
    name: "Qwen3 8B",
    kind: "llm",
    role: "laptop",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi"],
    runtime: "Ollama / MLX / LM Studio",
    ollamaTag: "qwen3:8b",
    huggingFaceId: "Qwen/Qwen3-8B",
    endpointHint: "http://127.0.0.1:11434",
    ramGbMin: 8,
    notes: "Fast default polish and translation model for most 8–16 GB laptops.",
  },
  {
    id: "gemma4-e4b",
    name: "Gemma 4 E4B",
    kind: "llm",
    role: "laptop",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi"],
    runtime: "Ollama / MLX",
    ollamaTag: "gemma4:e4b",
    huggingFaceId: "google/gemma-4-E4B-it",
    ramGbMin: 8,
    notes: "Compact Apache 2.0 laptop alternative for low-latency multilingual cleanup.",
  },
  {
    id: "gemma4-12b",
    name: "Gemma 4 12B",
    kind: "llm",
    role: "laptop",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi"],
    runtime: "Ollama / MLX",
    ollamaTag: "gemma4:12b",
    huggingFaceId: "google/gemma-4-12B-it",
    ramGbMin: 16,
    notes: "Higher-quality 8–16 GB laptop option when memory allows.",
  },
  {
    id: "qwen4-35b-a3b",
    name: "Qwen4 35B-A3B",
    kind: "llm",
    role: "flagship",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi"],
    runtime: "Ollama / MLX",
    ollamaTag: "qwen4:35b-a3b",
    huggingFaceId: "Qwen/Qwen4-35B-A3B",
    ramGbMin: 24,
    notes: "Flagship ultra-fast MoE (35B total, 3B active) for 24–32 GB+ machines.",
  },
  {
    id: "qwen3.6-35b-a3b",
    name: "Qwen3.6 35B-A3B",
    kind: "llm",
    role: "flagship",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi"],
    runtime: "Ollama / MLX",
    ollamaTag: "qwen3.6:35b-a3b",
    ramGbMin: 24,
    notes: "Previous-generation MoE flagship for 24 GB+ local polish.",
  },
  {
    id: "gemma4-26b-a4b",
    name: "Gemma 4 26B-A4B",
    kind: "llm",
    role: "flagship",
    license: "Apache-2.0",
    languages: ["zh-TW", "en", "ja", "vi"],
    runtime: "Ollama / MLX",
    ollamaTag: "gemma4:26b-a4b",
    ramGbMin: 24,
    notes: "Apache 2.0 MoE alternative for 24 GB+ workstations.",
  },
  {
    id: "qwen3-swallow-8b",
    name: "Qwen3 Swallow 8B",
    kind: "llm",
    role: "specialist",
    license: "Apache-2.0",
    languages: ["ja", "en"],
    runtime: "Ollama / Hugging Face",
    ollamaTag: "qwen3-swallow:8b",
    huggingFaceId: "tokyotech-llm/Qwen3-Swallow-8B-RL-v0.2",
    ramGbMin: 8,
    notes: "Japanese business/keigo specialist for Email, Slack, and LINE registers.",
  },
  {
    id: "qwen3-swallow-32b",
    name: "Qwen3 Swallow 32B",
    kind: "llm",
    role: "specialist",
    license: "Apache-2.0",
    languages: ["ja", "en"],
    runtime: "Ollama / Hugging Face",
    ollamaTag: "qwen3-swallow:32b",
    huggingFaceId: "tokyotech-llm/Qwen3-Swallow-32B-RL-v0.2",
    ramGbMin: 24,
    notes: "Larger Japanese keigo specialist for workstations.",
  },
];

export const DEFAULT_ASR_PRESET = ASR_PRESETS[0];
export const LIGHTWEIGHT_ASR_PRESET = ASR_PRESETS[1];
export const FALLBACK_ASR_PRESET = ASR_PRESETS.find((item) => item.id === "whisper-large-v3-turbo")!;
export const DEFAULT_LLM_PRESET = LLM_PRESETS[0];

export function hardwareTierForRam(ramGb: number): HardwareTier {
  if (ramGb >= 32) return "flagship";
  if (ramGb >= 24) return "workstation";
  return "laptop";
}

export function recommendLocalModels(ramGb: number, language: Lang | "auto" = "auto"): {
  tier: HardwareTier;
  asr: ModelPreset;
  asrSpecialist?: ModelPreset;
  llm: ModelPreset;
  llmSpecialist?: ModelPreset;
} {
  const tier = hardwareTierForRam(ramGb);
  const asr = ramGb < 8 ? LIGHTWEIGHT_ASR_PRESET : DEFAULT_ASR_PRESET;
  const asrSpecialist =
    language === "vi"
      ? ASR_PRESETS.find((item) => item.id === "gipformer-65m")
      : language === "ja"
        ? ASR_PRESETS.find((item) => item.id === "fun-asr-nano-mlt")
        : undefined;
  const llm =
    tier === "laptop"
      ? DEFAULT_LLM_PRESET
      : LLM_PRESETS.find((item) => item.id === "qwen4-35b-a3b") ?? DEFAULT_LLM_PRESET;
  const llmSpecialist = language === "ja" ? LLM_PRESETS.find((item) => item.id === "qwen3-swallow-8b") : undefined;
  return { tier, asr, asrSpecialist, llm, llmSpecialist };
}

export function specialistAsrFor(language: Lang | "auto"): ModelPreset | undefined {
  if (language === "vi") return ASR_PRESETS.find((item) => item.id === "gipformer-65m");
  if (language === "ja") return ASR_PRESETS.find((item) => item.id === "fun-asr-nano-mlt");
  return undefined;
}

export function listModelCatalog() {
  return { asr: ASR_PRESETS, llm: LLM_PRESETS, defaultAsr: DEFAULT_ASR_PRESET, defaultLlm: DEFAULT_LLM_PRESET };
}
