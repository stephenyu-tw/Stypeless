insert into glossary_terms (id, owner_sub, scope, term, aliases, phonetic, definition, locale)
values
  ('seed-zhishiwx', null, 'organization', '知識衛星', '["知识卫星","知識 衛星"]', '["zhi shi wei xing"]', 'Taiwan knowledge-media brand', 'zh-TW'),
  ('seed-qwen3', null, 'organization', 'Qwen3-ASR', '["Qwen3 ASR","qwen3 asr"]', '["qwen three asr"]', 'Open multilingual ASR model family', 'any'),
  ('seed-antigravity', null, 'organization', 'Antigravity', '["anti gravity","Anti Gravity"]', '[]', 'Partner engineering team name', 'any'),
  ('seed-funasr', null, 'organization', 'Fun-ASR-Nano', '["Fun ASR Nano"]', '[]', 'Compact FunASR model', 'any'),
  ('seed-sensevoice', null, 'organization', 'SenseVoiceSmall', '["SenseVoice Small"]', '[]', 'SenseVoice compact ASR model', 'any'),
  ('seed-stypeless', null, 'organization', 'Stypeless', '["stypeless","VoxForge","vox forge","Vox Forge"]', '[]', 'This product', 'any')
on conflict (id) do nothing;

insert into router_endpoints (id, name, kind, base_url, model, locality, enabled)
values
  ('builtin', 'Built-in Web Speech + cleanup', 'builtin', 'local://browser', 'web-speech', 'local', true),
  ('qwen3-17b', 'Qwen3-ASR-1.7B', 'asr', 'http://127.0.0.1:8000/v1', 'Qwen3-ASR-1.7B', 'local', false),
  ('qwen3-06b', 'Qwen3-ASR-0.6B', 'asr', 'http://127.0.0.1:8001/v1', 'Qwen3-ASR-0.6B', 'local', false),
  ('funasr-nano', 'Fun-ASR-Nano-2512', 'asr', 'http://127.0.0.1:8002/v1', 'Fun-ASR-Nano-2512', 'local', false),
  ('sensevoice', 'SenseVoiceSmall', 'asr', 'http://127.0.0.1:8003/v1', 'SenseVoiceSmall', 'local', false),
  ('whispercpp', 'whisper.cpp', 'asr', 'http://127.0.0.1:8080/v1', 'whisper', 'local', false),
  ('ollama', 'Ollama', 'llm', 'http://127.0.0.1:11434/v1', 'llama3.1', 'local', false),
  ('vllm', 'vLLM', 'llm', 'http://127.0.0.1:8000/v1', 'local-model', 'local', false),
  ('openai', 'OpenAI-compatible cloud', 'llm', 'https://api.openai.com/v1', 'gpt-4o-mini', 'cloud', false),
  ('groq', 'Groq Whisper', 'asr', 'https://api.groq.com/openai/v1', 'whisper-large-v3', 'cloud', false)
on conflict (id) do nothing;
