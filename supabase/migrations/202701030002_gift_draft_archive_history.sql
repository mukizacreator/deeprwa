-- Keep the existing soft-delete history action valid for draft deletion.
alter table public.gift_revisions
  drop constraint if exists gift_revisions_action_check;
alter table public.gift_revisions
  add constraint gift_revisions_action_check
  check (action in ('save', 'publish', 'archive', 'restore', 'draft.discard'));
