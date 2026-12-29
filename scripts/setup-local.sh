#!/usr/bin/env bash
set -euo pipefail

# Stypeless local-first bootstrap for macOS and Linux.
# Installs Ollama when missing, pulls a hardware-tier Apache 2.0 polish model,
# and prints the Qwen3-ASR / whisper.cpp commands for $0 dictation.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OS="$(uname -s)"
ARCH="$(uname -m)"

ram_gb() {
  if [[ "$OS" == "Darwin" ]]; then
    echo $(( $(sysctl -n hw.memsize) / 1024 / 1024 / 1024 ))
  elif [[ -r /proc/meminfo ]]; then
    awk '/MemTotal/ { printf "%d", $2 / 1024 / 1024 }' /proc/meminfo
  else
    echo 16
  fi
}

RAM="$(ram_gb)"
if (( RAM >= 24 )); then
  LLM_MODEL="${STYLELESS_LLM_MODEL:-${VOXFORGE_LLM_MODEL:-qwen4:35b-a3b}}"
  TIER="flagship"
else
  LLM_MODEL="${STYLELESS_LLM_MODEL:-${VOXFORGE_LLM_MODEL:-qwen3:8b}}"
  TIER="laptop"
fi

echo "Stypeless local setup"
echo "OS=$OS ARCH=$ARCH RAM=${RAM}GB tier=$TIER"
echo "Default ASR: Qwen3-ASR-1.7B (Apache 2.0)"
echo "Default LLM: $LLM_MODEL (Apache 2.0)"

if ! command -v ollama >/dev/null 2>&1; then
  echo "Ollama not found. Install from https://ollama.com/download then re-run this script."
  if [[ "$OS" == "Darwin" ]] && command -v brew >/dev/null 2>&1; then
    echo "Homebrew detected. Attempting: brew install ollama"
    brew install ollama || true
  fi
fi

if command -v ollama >/dev/null 2>&1; then
  if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
    echo "Starting Ollama..."
    nohup ollama serve >/tmp/stypeless-ollama.log 2>&1 &
    sleep 2
  fi
  echo "Pulling $LLM_MODEL ..."
  ollama pull "$LLM_MODEL"
  echo "Warming Ollama model with keep_alive..."
  curl -fsS http://127.0.0.1:11434/api/generate \
    -H "content-type: application/json" \
    -d "{\"model\":\"$LLM_MODEL\",\"prompt\":\" \",\"stream\":false,\"keep_alive\":\"60m\"}" >/dev/null || true
  if (( RAM >= 8 )); then
    echo "Optional Japanese keigo specialist: ollama pull qwen3-swallow:8b"
  fi
else
  echo "Skipping model pull until Ollama is installed."
fi

cat <<EOF

Local ASR options (pick one):

1) Recommended 4-language default — Qwen3-ASR-1.7B
   Apple Silicon:
     pip install -U mlx-audio
     python -m mlx_audio.server --model mlx-community/Qwen3-ASR-1.7B-8bit --port 8000
   Windows/Linux:
     serve Qwen/Qwen3-ASR-1.7B behind an OpenAI-compatible /v1/audio/transcriptions endpoint
     or sherpa-onnx with the Qwen3-ASR export.

2) Lightweight laptop ASR — Qwen3-ASR-0.6B
     python -m mlx_audio.server --model mlx-community/Qwen3-ASR-0.6B-8bit --port 8001

3) Universal fallback — whisper.cpp large-v3-turbo on port 8179
     # Keep native whisper-server off 8178; the Stypeless daemon listens on 8178
     # and forwards to WHISPER_SERVER_PORT (default 8179).
     git clone https://github.com/ggerganov/whisper.cpp
     cd whisper.cpp && cmake -B build && cmake --build build -j
     ./build/bin/whisper-server -m models/ggml-large-v3-turbo.bin --port 8179

Language specialists:
  Vietnamese: g-group-ai-lab/gipformer-65M-rnnt or vinai/PhoWhisper-large
  Japanese:   Fun-ASR-Nano-Multilingual

4) Built-in warm ASR daemon (loads at process start, default port 8178)
     WHISPER_CPP_MODEL=/path/to/ggml-model.bin node scripts/local-asr-server.mjs
     # Test-only stub: STYPELESS_TEST_STUB=1 node scripts/local-asr-server.mjs

Then start the studio:
  cd "$ROOT"
  npm install
  npm run asr:local &
  npm run dev
  npm run bench          # cold vs warm latency for ZH/EN/JA/VI

Environment defaults:
  LOCAL_QWEN_ASR_URL=http://127.0.0.1:8000/v1/audio/transcriptions
  LOCAL_ASR_URL=http://127.0.0.1:8178/v1/audio/transcriptions
  OLLAMA_URL=http://127.0.0.1:11434
  LOCAL_LLM_MODEL=$LLM_MODEL
EOF
