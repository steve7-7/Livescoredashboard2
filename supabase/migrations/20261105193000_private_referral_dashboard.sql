-- Owner-only projection; never return a referred user's auth id, name, email,
-- metadata, or payment reference. No client access to auth.users/user_plans.
begin;
create or replace function public.get_referral_dashboard(p_offset integer default 0, p_limit integer default 100)
returns table (
  referral_id uuid,
  registered_at timestamptz,
  current_plan text,
  commission_rate_basis_points integer,
  commissions jsonb
)
language sql stable security definer set search_path = public as $$
  select r.id, u.created_at,
    case when up.plan = 'premium' and (up.plan_expires_at is null or up.plan_expires_at > now())
      then 'premium' else 'free' end,
    1500,
    coalesce((select jsonb_agg(jsonb_build_object(
      'currency', earnings.currency,
      'pending_minor', earnings.pending_minor,
      'paid_minor', earnings.paid_minor,
      'reversed_minor', earnings.reversed_minor,
      'purchases', earnings.purchases
    ) order by earnings.currency) from (
      select c.currency,
        coalesce(sum(c.commission_amount_minor) filter (where c.status = 'pending'),0) as pending_minor,
        coalesce(sum(c.commission_amount_minor) filter (where c.status = 'paid'),0) as paid_minor,
        coalesce(sum(c.commission_amount_minor) filter (where c.status = 'reversed'),0) as reversed_minor,
        count(*) filter (where c.status <> 'reversed') as purchases
      from public.referral_commissions c
      where c.referral_id = r.id and c.referrer_id = auth.uid()
      group by c.currency
    ) earnings), '[]'::jsonb)
  from public.referrals r
  join auth.users u on u.id = r.referred_user_id
  left join public.user_plans up on up.user_id = r.referred_user_id
  where r.referrer_id = auth.uid()
  order by r.created_at, r.id
  limit least(greatest(coalesce(p_limit,100),1),100)
  offset greatest(coalesce(p_offset,0),0);
$$;
revoke all on function public.get_referral_dashboard(integer,integer) from public, anon;
grant execute on function public.get_referral_dashboard(integer,integer) to authenticated;
commit;
