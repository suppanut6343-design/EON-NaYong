-- Na Yong EOC : health facilities use the Ministry of Public Health's official codes (hcode.moph.go.th)
-- 5-digit code is the primary key (it is what HOSxP / 43-file exports use); 9-digit new code kept alongside.

alter table public.profiles drop constraint if exists profiles_facility_id_fkey;
alter table public.profiles add constraint profiles_facility_id_fkey
  foreign key (facility_id) references public.facilities(id) on update cascade;
alter table public.vulnerable_people drop constraint if exists vulnerable_people_facility_id_fkey;
alter table public.vulnerable_people add constraint vulnerable_people_facility_id_fkey
  foreign key (facility_id) references public.facilities(id) on update cascade;
alter table public.import_batches drop constraint if exists import_batches_facility_id_fkey;
alter table public.import_batches add constraint import_batches_facility_id_fkey
  foreign key (facility_id) references public.facilities(id) on update cascade;

alter table public.facilities add column if not exists hcode9 text;
alter table public.facilities add column if not exists moo int;
alter table public.facilities add column if not exists coord_source text;   -- where lat/lng came from

update public.facilities set id = '11413' where id = 'NY-HOSP';
update public.facilities set id = '00886' where id = 'NY-SSA';

insert into public.facilities (id, hcode9, name, type, tambon_code, moo) values
  ('11413', 'EA0011413', 'โรงพยาบาลนาโยง',                                   'รพ.',     '920801', 2),
  ('00886', 'BA0000886', 'สำนักงานสาธารณสุขอำเภอนาโยง',                         'สสอ.',    '920801', 2),
  ('09755', 'GA0009755', 'รพ.สต.ช่อง',                                       'รพ.สต.', '920802', 3),
  ('09756', 'GA0009756', 'รพ.สต.ละมอ',                                       'รพ.สต.', '920803', 4),
  ('09757', 'GA0009757', 'รพ.สต.บ้านหนองยวน ตำบลละมอ',                         'รพ.สต.', '920803', 5),
  ('09758', 'GA0009758', 'รพ.สต.โคกสะบ้า',                                    'รพ.สต.', '920804', 6),
  ('09759', 'GA0009759', 'รพ.สต.นาหมื่นศรี',                                   'รพ.สต.', '920805', 8),
  ('09760', 'GA0009760', 'รพ.สต.นาข้าวเสีย',                                   'รพ.สต.', '920806', 2),
  ('09761', 'GA0009761', 'รพ.สต.บ้านมาบบอน ตำบลนาข้าวเสีย',                      'รพ.สต.', '920806', 9)
on conflict (id) do update set hcode9 = excluded.hcode9, tambon_code = excluded.tambon_code, moo = excluded.moo;

-- hospital location from OpenStreetMap (the only Na Yong facility mapped there); others are filled in by an admin
update public.facilities set lat = 7.5688205, lng = 99.6942651, coord_source = 'OpenStreetMap'
 where id = '11413' and lat is null;
