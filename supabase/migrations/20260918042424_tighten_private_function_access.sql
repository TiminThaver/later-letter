-- Supabase grants function execution to API roles through default privileges.
-- Revoke those explicit grants, then add back only the one user-facing RPC.
revoke all on function public.consume_rate_limit(text,integer,integer) from public, anon, authenticated;
revoke all on function public.verify_letter_token(text) from public, anon, authenticated;
revoke all on function public.claim_verified_letters() from public, anon, authenticated;
revoke all on function public.claim_due_letters(integer) from public, anon, authenticated;
revoke all on function public.complete_letter_delivery(uuid,text) from public, anon, authenticated;
revoke all on function public.fail_letter_delivery(uuid,text) from public, anon, authenticated;
revoke all on function public.manage_owned_letter(uuid,uuid,text,timestamptz,public.letter_visibility) from public, anon, authenticated;
revoke all on function public.prepare_recipient_change(uuid,uuid,extensions.citext,text,timestamptz) from public, anon, authenticated;
revoke all on function public.get_public_letters(integer,integer) from public, anon, authenticated;
revoke all on function public.is_public_letter(uuid) from public, anon, authenticated;
revoke all on function public.supabase_heartbeat() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.create_profile_for_user() from public, anon, authenticated;

grant execute on function public.claim_verified_letters() to authenticated;

-- Retire the previous booking app's unauthenticated RPC surface while preserving its data.
revoke all on function public.release_expired_holds() from public, anon, authenticated;
revoke all on function public.hold_slot(uuid,uuid,integer) from public, anon, authenticated;
revoke all on function public.confirm_booking(uuid,text,text,integer,text,text) from public, anon, authenticated;
