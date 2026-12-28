update glossary_terms
set term = 'Stypeless',
    aliases = '["stypeless","VoxForge","vox forge","Vox Forge"]',
    definition = 'This product'
where id in ('seed-voxforge', 'seed-stypeless');

insert into glossary_terms (id, owner_sub, scope, term, aliases, phonetic, definition, locale)
values
  ('seed-stypeless', null, 'organization', 'Stypeless', '["stypeless","VoxForge"]', '[]', 'This product', 'any'),
  ('seed-phowhisper', null, 'organization', 'PhoWhisper', '["pho whisper","Pho Whisper"]', '[]', 'Vietnamese Whisper ASR family', 'vi'),
  ('seed-gipformer', null, 'organization', 'Gipformer', '["gip former"]', '[]', 'Compact Vietnamese RNNT ASR model', 'vi')
on conflict (id) do nothing;

insert into router_endpoints (id, name, kind, base_url, model, locality, enabled)
values
  ('qwen3-asr-17b-default', 'Qwen3-ASR-1.7B (default)', 'asr', 'http://127.0.0.1:8000/v1/audio/transcriptions', 'Qwen3-ASR-1.7B', 'local', true),
  ('qwen3-asr-06b', 'Qwen3-ASR-0.6B', 'asr', 'http://127.0.0.1:8001/v1/audio/transcriptions', 'Qwen3-ASR-0.6B', 'local', false),
  ('gipformer', 'Gipformer 65M RNNT', 'asr', 'http://127.0.0.1:8010/v1/audio/transcriptions', 'gipformer-65M-rnnt', 'local', false),
  ('phowhisper', 'PhoWhisper-large', 'asr', 'http://127.0.0.1:8011/v1/audio/transcriptions', 'PhoWhisper-large', 'local', false),
  ('whispercpp-8178', 'whisper.cpp turbo fallback', 'asr', 'http://127.0.0.1:8178/v1/audio/transcriptions', 'whisper-large-v3-turbo', 'local', true),
  ('ollama-qwen3-8b', 'Ollama qwen3:8b', 'llm', 'http://127.0.0.1:11434/v1', 'qwen3:8b', 'local', true),
  ('ollama-qwen4', 'Ollama qwen4:35b-a3b', 'llm', 'http://127.0.0.1:11434/v1', 'qwen4:35b-a3b', 'local', false),
  ('groq-turbo', 'Groq whisper-large-v3-turbo', 'asr', 'https://api.groq.com/openai/v1', 'whisper-large-v3-turbo', 'cloud', false)
on conflict (id) do nothing;
