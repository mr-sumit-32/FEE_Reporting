create extension if not exists "pgcrypto";

create table if not exists public.fees (
  fee_id text primary key,
  full_name text not null,
  contact text not null default '',
  city text not null,
  zone text not null check (zone in ('North', 'South', 'East', 'West', 'Central')),
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  onboarded_at timestamptz not null default now()
);

create table if not exists public.outlets (
  outlet_id text primary key,
  store_name text not null,
  city text not null,
  zone text not null check (zone in ('North', 'South', 'East', 'West', 'Central')),
  assigned_fee_id text references public.fees(fee_id) on delete set null,
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  onboarded_at timestamptz not null default now()
);

create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  report_date date not null default current_date,
  fee_id text not null references public.fees(fee_id),
  outlet_id text references public.outlets(outlet_id),
  outlet_label_snapshot text not null,
  shift_status text not null check (
    shift_status in ('Regular Store Visit', 'Split Shift', 'Training Only', 'Store Closed', 'Week Off')
  ),
  in_time time,
  out_time time,
  training_conducted boolean not null default false,
  staff_present integer default 0 check (staff_present >= 0),
  staff_trained integer default 0 check (staff_trained >= 0),
  new_staff_trained integer default 0 check (new_staff_trained >= 0),
  training_duration text,
  training_topics text[] default '{}',
  live_demo_done boolean default false,
  fragrance_categories text[] default '{}',
  top_3_products text,
  knowledge_before integer check (knowledge_before between 1 and 5),
  knowledge_after integer check (knowledge_after between 1 and 5),
  staff_knowledge_gaps text,
  customers_attended integer default 0 check (customers_attended >= 0),
  perfume_trials_given integer default 0 check (perfume_trials_given >= 0),
  consultations_conducted integer default 0 check (consultations_conducted >= 0),
  positive_feedback text[] default '{}',
  customer_objections text[] default '{}',
  feedback_notes text,
  units_18ml integer default 0 check (units_18ml >= 0),
  units_30ml integer default 0 check (units_30ml >= 0),
  units_75ml integer default 0 check (units_75ml >= 0),
  units_100ml integer default 0 check (units_100ml >= 0),
  units_deo_150ml integer default 0 check (units_deo_150ml >= 0),
  units_gift_pack_18ml integer default 0 check (units_gift_pack_18ml >= 0),
  total_units_sold integer generated always as (
    coalesce(units_18ml, 0) + coalesce(units_30ml, 0) + coalesce(units_75ml, 0) +
    coalesce(units_100ml, 0) + coalesce(units_deo_150ml, 0) + coalesce(units_gift_pack_18ml, 0)
  ) stored,
  variant_breakdown text,
  sales_amount numeric(12, 2) default 0 check (sales_amount >= 0),
  daily_target numeric(12, 2) default 0 check (daily_target >= 0),
  mtd_achievement numeric(12, 2) default 0 check (mtd_achievement >= 0),
  best_selling_category text,
  best_selling_variant text,
  stock_movement text,
  lms_completed_today integer default 0 check (lms_completed_today >= 0),
  lms_pending_total integer default 0 check (lms_pending_total >= 0),
  lms_status text,
  confidence_rating integer check (confidence_rating between 1 and 5),
  taught_well_today text,
  learned_today text,
  improvement_areas text[] default '{}',
  operational_challenges text[] default '{}',
  support_required text,
  tomorrow_outlet_label text,
  tomorrow_focus text,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_unique_daily_report
  on public.daily_reports (report_date, fee_id, coalesce(outlet_id, 'OTHER'));

create or replace view public.fee_scorecard as
select
  f.fee_id,
  f.full_name as fee_name,
  f.city,
  f.zone,
  count(r.id) filter (where r.shift_status not in ('Week Off', 'Store Closed')) as days_reported,
  coalesce(sum(r.sales_amount), 0) as total_sales,
  coalesce(sum(r.daily_target), 0) as total_target,
  case when coalesce(sum(r.daily_target), 0) > 0
       then round((sum(r.sales_amount) / sum(r.daily_target)) * 100, 1)
       else 0 end as target_pct,
  coalesce(sum(r.total_units_sold), 0) as total_units,
  case when coalesce(sum(r.total_units_sold), 0) > 0
       then round(sum(r.sales_amount) / sum(r.total_units_sold), 0)
       else 0 end as asp,
  case when coalesce(sum(r.customers_attended), 0) > 0
       then round((sum(r.perfume_trials_given)::numeric / sum(r.customers_attended)) * 100, 1)
       else 0 end as trial_rate_pct,
  case when coalesce(sum(r.staff_present), 0) > 0
       then round((sum(r.staff_trained)::numeric / sum(r.staff_present)) * 100, 1)
       else 0 end as training_coverage_pct,
  round(coalesce(avg(r.knowledge_after - r.knowledge_before), 0), 1) as avg_knowledge_lift,
  round(coalesce(avg(r.confidence_rating), 0), 1) as avg_confidence,
  (
    select r2.lms_pending_total
    from public.daily_reports r2
    where r2.fee_id = f.fee_id
    order by r2.report_date desc, r2.created_at desc
    limit 1
  ) as latest_lms_pending
from public.fees f
left join public.daily_reports r on r.fee_id = f.fee_id
where f.status = 'Active'
group by f.fee_id, f.full_name, f.city, f.zone
order by total_sales desc;

insert into public.fees (fee_id, full_name, contact, city, zone, status) values
  ('FEE-001', 'Priya taak', '', 'Ludhiana', 'North', 'Active'),
  ('FEE-002', 'Mohit', '', 'Amritsar', 'North', 'Active')
on conflict (fee_id) do nothing;

insert into public.outlets (outlet_id, store_name, city, zone, assigned_fee_id, status) values
  ('4391', 'NATH STORE', 'Ludhiana', 'North', 'FEE-001', 'Active'),
  ('3213', 'BATRA LEHENGA HOUSE', 'Ludhiana', 'North', 'FEE-001', 'Active'),
  ('1240', 'ANIL GEN STORE', 'Ludhiana', 'North', 'FEE-001', 'Active'),
  ('5357', 'SINGLA KAR BANDAR', 'Ludhiana', 'North', 'FEE-001', 'Active'),
  ('4655', 'WOMAN COLLECTION', 'Ludhiana', 'North', 'FEE-001', 'Active'),
  ('5572', 'HEAVEN CORNER', 'Ludhiana', 'North', 'FEE-001', 'Active'),
  ('3055', 'RR COSMETIC', 'Ludhiana', 'North', 'FEE-001', 'Active'),
  ('1072', 'BABA JI DI HATTI', 'Amritsar', 'North', 'FEE-002', 'Active'),
  ('2877', 'BHARDWAJ GEN STORE', 'Amritsar', 'North', 'FEE-002', 'Active'),
  ('2894', 'BHAU DI HATTI', 'Amritsar', 'North', 'FEE-002', 'Active'),
  ('4901', 'RIDHIMA GEN STORE', 'Amritsar', 'North', 'FEE-002', 'Active'),
  ('5657', 'MAHAJAN COLLECTION', 'Amritsar', 'North', 'FEE-002', 'Active'),
  ('3758', 'SHIV SHAKTI GEN STORE', 'Amritsar', 'North', 'FEE-002', 'Active')
on conflict (outlet_id) do nothing;

alter table public.fees enable row level security;
alter table public.outlets enable row level security;
alter table public.daily_reports enable row level security;

create policy "dev_all_fees" on public.fees for all using (true) with check (true);
create policy "dev_all_outlets" on public.outlets for all using (true) with check (true);
create policy "dev_all_reports" on public.daily_reports for all using (true) with check (true);
