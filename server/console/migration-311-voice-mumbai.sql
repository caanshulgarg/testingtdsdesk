-- migration-311-voice-mumbai.sql (1-Jan-2027, branch next-oss-tinyasr). Tested by tests/run_migration311.py. NOT applied.
-- Why (the owner, 1-Jan-2027): voice typing is heard first on FinCom's own Mumbai server (TinyASR, server/ml-asr), so the
-- voice stays in India, with Whisper on Groq as the automatic fallback (server/fincom-transcribe). The owner may want
-- Groq only for a while (say, while the Mumbai server is being changed): the console's AI page already offers a model
-- choice for a feature whose model_settable is true, and ai_allowed already hands `model` to the function.
-- What 311 does: the registry row "voice" gets model_settable, the two choices (tinyasr-mumbai, whisper-groq) and the
-- words for the screen. `model` stays as it is (null: the function's own choice, Mumbai first). Data only: no table,
-- column or function added or changed (so no SECURITY DEFINER function here); ai_features' grants restated as 121 made
-- them. Safe twice.
-- Check after:  select model_settable, models_allowed, model_default, model from public.ai_features where code = 'voice';
-- Undo:         update public.ai_features set model_settable = false, models_allowed = '{}', model = null,
--                 model_default = 'whisper-large-v3 (turbo for a long clip); claude-haiku-5-5 for names',
--                 description = 'Clearer listening (Whisper on Groq), and names corrected' where code = 'voice';
begin;
set local lock_timeout = '3s';

do $g$
begin
  if to_regclass('public.ai_features') is null then raise exception '311: public.ai_features is missing (needs 121), nothing changed'; end if;
  if not exists (select 1 from public.ai_features where code = 'voice') then raise exception '311: the feature voice is missing (needs 121), nothing changed'; end if;
  if exists (select 1 from public.ai_features where code = 'voice' and model is not null and model not in ('tinyasr-mumbai', 'whisper-groq')) then
    raise exception '311: voice has a model set that is not one of the new choices, nothing changed';
  end if;
end $g$;

update public.ai_features
   set model_settable = true,
       models_allowed = '{tinyasr-mumbai,whisper-groq}',
       model_default = 'TinyASR on FinCom''s Mumbai server, Whisper large-v3 on Groq when it fails; claude-haiku-5-5 for names',
       description = 'Listening on FinCom''s own Mumbai server (Whisper on Groq when it is down), and names corrected',
       updated_at = now()
 where code = 'voice'
   and (model_settable is distinct from true or models_allowed is distinct from '{tinyasr-mumbai,whisper-groq}'::text[]);

revoke all on public.ai_features from public, anon, authenticated;
grant select, insert, update, delete on public.ai_features to service_role;

commit;
