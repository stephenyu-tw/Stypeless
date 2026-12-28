# Stypeless local-first bootstrap for Windows.
# Installs Ollama when missing, pulls a hardware-tier Apache 2.0 polish model,
# and prints Qwen3-ASR / whisper.cpp commands for $0 dictation.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

function Get-RamGb {
  $bytes = (Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
  return [int][math]::Floor($bytes / 1GB)
}

$Ram = Get-RamGb
if ($Ram -ge 24) {
  $Llm = if ($env:STYLELESS_LLM_MODEL) { $env:STYLELESS_LLM_MODEL } elseif ($env:VOXFORGE_LLM_MODEL) { $env:VOXFORGE_LLM_MODEL } else { "qwen4:35b-a3b" }
  $Tier = "flagship"
} else {
  $Llm = if ($env:STYLELESS_LLM_MODEL) { $env:STYLELESS_LLM_MODEL } elseif ($env:VOXFORGE_LLM_MODEL) { $env:VOXFORGE_LLM_MODEL } else { "qwen3:8b" }
  $Tier = "laptop"
}

Write-Host "Stypeless local setup"
Write-Host "RAM=${Ram}GB tier=$Tier"
Write-Host "Default ASR: Qwen3-ASR-1.7B (Apache 2.0)"
Write-Host "Default LLM: $Llm (Apache 2.0)"

$ollama = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollama) {
  Write-Host "Ollama not found. Install from https://ollama.com/download then re-run this script."
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "Attempting: winget install Ollama.Ollama"
    winget install --id Ollama.Ollama -e --accept-source-agreements --accept-package-agreements
  }
}

$ollama = Get-Command ollama -ErrorAction SilentlyContinue
if ($ollama) {
  try {
    Invoke-WebRequest -UseBasicParsing http://127.0.0.1:11434/api/tags | Out-Null
  } catch {
    Write-Host "Starting Ollama..."
    Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 2
  }
  Write-Host "Pulling $Llm ..."
  ollama pull $Llm
} else {
  Write-Host "Skipping model pull until Ollama is installed."
}

Write-Host @"

Local ASR options (pick one):

1) Recommended 4-language default — Qwen3-ASR-1.7B
   Serve Qwen/Qwen3-ASR-1.7B with an OpenAI-compatible local server
   or sherpa-onnx on Windows, listening on port 8000.

2) Lightweight laptop ASR — Qwen3-ASR-0.6B on port 8001

3) Universal fallback — whisper.cpp large-v3-turbo on port 8178
   Download a Windows whisper.cpp build and run:
   whisper-server.exe -m models/ggml-large-v3-turbo.bin --port 8178

Language specialists:
  Vietnamese: g-group-ai-lab/gipformer-65M-rnnt or vinai/PhoWhisper-large
  Japanese:   Fun-ASR-Nano-Multilingual

Then start the studio:
  cd $Root
  npm install
  npm run dev

Environment defaults:
  LOCAL_QWEN_ASR_URL=http://127.0.0.1:8000/v1/audio/transcriptions
  LOCAL_ASR_URL=http://127.0.0.1:8178/v1/audio/transcriptions
  OLLAMA_URL=http://127.0.0.1:11434
  LOCAL_LLM_MODEL=$Llm
"@
