-- Telekoms Wireless CRM — seed data.
-- Run AFTER supabase/migrations/0001_initial_schema.sql.
-- Safe to re-run: leadgen_id uniqueness is handled via on conflict do nothing.

begin;

-- Leads ---------------------------------------------------------------
insert into public.leads
  (leadgen_id, full_name, phone, email, suburb, package, source, campaign, stage,
   coverage, monthly_value, install_date, next_follow_up, lost_reason_code,
   lost_reason_note, created_at)
values
  ('TW-1001', 'Thandi Mkhize',      '082 555 0143', 'thandi.m@gmail.com',    'Reservoir Hills', '10 Mbps Uncapped',  'Meta ad',  'Durban Fibre Q4', 'New lead',        'Unknown',     null,   null,                 current_date + 1, '',                          '',                              now() - interval '2 days'),
  ('TW-1002', 'Ravin Naidoo',       '0835550199',   'ravin.naidoo@yahoo.com','Chatsworth',      '20 Mbps Uncapped',  'Meta ad',  'Durban Fibre Q4', 'Contacted',       'Unknown',     null,   null,                 current_date,     '',                          '',                              now() - interval '4 days'),
  ('TW-1003', 'Sarah Pillay',       '072 555 0117', 'sarah.p@gmail.com',     'Phoenix',         '20 Mbps Uncapped',  'WhatsApp', '',                'Coverage checked','Covered',     null,   null,                 current_date - 1, '',                          '',                              now() - interval '5 days'),
  ('TW-1004', 'Lungelo Dlamini',    '0825550231',   'lungelo.d@gmail.com',   'Umhlanga',        '50 Mbps Uncapped',  'Meta ad',  'Umhlanga Launch', 'Quote sent',      'Covered',     699.00, null,                 current_date,     '',                          '',                              now() - interval '6 days'),
  ('TW-1005', 'Priya Govender',     '083 555 0278', 'priya.g@outlook.com',   'Pinetown',        '10 Mbps Uncapped',  'Referral', '',                'Quote sent',      'Covered',     449.00, null,                 current_date + 2, '',                          '',                              now() - interval '7 days'),
  ('TW-1006', 'Bongani Ndlovu',     '0725550312',   'b.ndlovu@gmail.com',    'Westville',       '100 Mbps Uncapped', 'Website',  '',                'Install booked',  'Covered',     899.00, current_date + 5,   current_date + 1, '',                          '',                              now() - interval '9 days'),
  ('TW-1007', 'Ayesha Khan',        '082 555 0345', 'ayesha.k@gmail.com',    'Durban North',    '50 Mbps Uncapped',  'Meta ad',  'Durban Fibre Q4', 'Install booked',  'Covered',     699.00, current_date + 7,   current_date,     '',                          '',                              now() - interval '10 days'),
  ('TW-1008', 'Sipho Zulu',         '0835550377',   'sipho.z@gmail.com',     'Verulam',         '10 Mbps Uncapped',  'Walk-in',  '',                'Active',          'Covered',     399.00, current_date - 20,  null,             '',                          '',                              now() - interval '25 days'),
  ('TW-1009', 'Karen Botha',        '072 555 0402', 'karen.b@gmail.com',     'Umhlanga',        '50 Mbps Uncapped',  'Meta ad',  'Umhlanga Launch', 'Active',          'Covered',     749.00, current_date - 15,  null,             '',                          '',                              now() - interval '21 days'),
  ('TW-1010', 'Devon Chetty',       '0825550433',   'devon.c@gmail.com',     'Chatsworth',      '20 Mbps Uncapped',  'WhatsApp', '',                'Active',          'Covered',     549.00, current_date - 12,  null,             '',                          '',                              now() - interval '18 days'),
  ('TW-1011', 'Naledi Mokoena',     '083 555 0468', 'naledi.m@gmail.com',    'Phoenix',         '50 Mbps Uncapped',  'Meta ad',  'Durban Fibre Q4', 'Lost',            'Not covered', null,   null,                 null,             'No coverage',               'No line of sight to tower.',    now() - interval '8 days'),
  ('TW-1012', 'Wayne Ngcobo',       '0725550491',   'wayne.n@gmail.com',     'Pinetown',        '100 Mbps Uncapped', 'Meta ad',  'Umhlanga Launch', 'Lost',            'Covered',     null,   null,                 null,             'Price',                     'Went with a cheaper LTE promo.', now() - interval '11 days'),
  ('TW-1013', '082 555 0143',       '082 555 0143', '',                      'Reservoir Hills', '',                  'Meta ad',  'Durban Fibre Q4', 'New lead',        'Unknown',     null,   null,                 current_date - 1, '',                          '',                              now() - interval '1 day')
on conflict (leadgen_id) do nothing;

-- Activate timestamps for Active rows.
update public.leads
set activated_at = created_at
where stage = 'Active' and activated_at is null;

-- Notes ---------------------------------------------------------------
with l as (select id, leadgen_id from public.leads where leadgen_id in ('TW-1003','TW-1004','TW-1006'))
insert into public.notes (lead_id, author_id, body, created_at)
select l.id, null,
  case l.leadgen_id
    when 'TW-1003' then 'Confirmed unit number and gate code. Waiting on coverage check result.'
    when 'TW-1004' then 'Sent R699 quote, customer asked about router included. Follow up Friday.'
    else 'Install team scheduled, customer available morning slot only.'
  end,
  now() - interval '1 day'
from l
where not exists (
  select 1 from public.notes n where n.lead_id = l.id
);

-- Ad spend (current month, relative to run date) -----------------------
insert into public.ad_spend_daily (spend_date, campaign, amount)
values
  (date_trunc('month', current_date)::date + 0, 'Durban Fibre Q4', 450.00),
  (date_trunc('month', current_date)::date + 1, 'Durban Fibre Q4', 520.00),
  (date_trunc('month', current_date)::date + 2, 'Umhlanga Launch', 310.00),
  (date_trunc('month', current_date)::date + 3, 'Durban Fibre Q4', 480.00),
  (date_trunc('month', current_date)::date + 4, 'Umhlanga Launch', 295.00),
  (current_date, 'Durban Fibre Q4', 500.00)
on conflict (spend_date, campaign) do nothing;

commit;
